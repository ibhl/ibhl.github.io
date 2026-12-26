import { normalizeGame, normalizeMember, normalizeSeason, normalizeTeam } from '../domain/normalize.js';
import { createActions } from './actions.js';

const CDN = 'https://www.gstatic.com/firebasejs/12.6.0';

export async function createFirebaseStore(config) {
  const [{ initializeApp }, auth, fs] = await Promise.all([
    import(`${CDN}/firebase-app.js`),
    import(`${CDN}/firebase-auth.js`),
    import(`${CDN}/firebase-firestore.js`),
  ]);
  const app = initializeApp(config);
  const authentication = auth.getAuth(app);
  // The on-device cache means a repeat visit only downloads what changed.
  const db = fs.initializeFirestore(app, {
    localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
  });

  const plain = (snapshot) => {
    const data = snapshot.data();
    if (data && typeof data.updatedAt?.toMillis === 'function') data.updatedAt = data.updatedAt.toMillis();
    return data;
  };

  // An empty answer from the cache only means "not downloaded yet", so wait for the server.
  const watchList = (path, normalize, cb, onError, serverOnly = false) => fs.onSnapshot(
    fs.collection(db, path), { includeMetadataChanges: true },
    (s) => { if (!(s.metadata.fromCache && (s.empty || serverOnly))) cb(s.docs.map((d) => normalize(d.id, plain(d)))); },
    onError);
  const watchDoc = (path, cb, onError) => fs.onSnapshot(
    fs.doc(db, path), { includeMetadataChanges: true },
    (s) => { if (s.exists() || !s.metadata.fromCache) cb(s.exists() ? plain(s) : null); },
    onError);
  /** Calls back once both sources have arrived, then on every change. */
  const both = (first, second, cb) => {
    const values = [];
    const receive = (i) => (value) => {
      values[i] = value;
      if (values[0] !== undefined && values[1] !== undefined) cb(values[0], values[1]);
    };
    const stops = [first(receive(0)), second(receive(1))];
    return () => stops.forEach((stop) => stop());
  };

  const transact = (fn) => fs.runTransaction(db, (tx) => fn({
    get: async (path) => (await tx.get(fs.doc(db, path))).data(),
    set: (path, data) => tx.set(fs.doc(db, path), data),
    delete: (path) => tx.delete(fs.doc(db, path)),
    now: () => fs.serverTimestamp(),
  }));
  const list = async (path) =>
    (await fs.getDocsFromServer(fs.collection(db, path))).docs.map((d) => ({ id: d.id, data: d.data() }));

  return {
    demo: false,
    subscribeLeague: (cb, onError) => both(
      (done) => watchDoc('config/league', done, onError),
      (done) => watchList('seasons', normalizeSeason, done, onError),
      (config, seasons) => cb({ currentSeasonId: config?.currentSeasonId ?? null, seasons })),
    subscribeSeason: (id, cb, onError) => both(
      (done) => watchList(`seasons/${id}/teams`, normalizeTeam, done, onError),
      (done) => watchList(`seasons/${id}/games`, normalizeGame, done, onError),
      (teams, games) => cb({ teams, games })),
    subscribeSession(cb, onError) {
      let stopMember = () => {};
      const stopAuth = auth.onAuthStateChanged(authentication, (account) => {
        stopMember();
        stopMember = () => {};
        if (!account?.email) return cb({ user: null, member: null });
        const email = account.email.toLowerCase();
        const user = { email, name: account.displayName ?? email };
        stopMember = watchDoc(`members/${email}`,
          (data) => cb({ user, member: data ? normalizeMember(email, data) : null }),
          (error) => { cb({ user, member: null }); onError?.(error); });
      });
      return () => { stopMember(); stopAuth(); };
    },
    // The cache may hold only this admin's own record, which would look like the full list.
    subscribeMembers: (cb, onError) => watchList('members', normalizeMember, cb, onError, true),
    async signIn() {
      const provider = new auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      try {
        await auth.signInWithPopup(authentication, provider);
      } catch (error) {
        if (!['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(error.code)) throw error;
      }
    },
    signOut: () => auth.signOut(authentication),
    ...createActions({ transact, list }),
  };
}
