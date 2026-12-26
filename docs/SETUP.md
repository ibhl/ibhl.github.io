# Going live

The site runs as a demo until you connect a Firebase project. Firebase's free Spark plan is enough and needs no payment card.

## 1. Create the Firebase project

1. Open [console.firebase.google.com](https://console.firebase.google.com), sign in with the Google account that should own the league's data, and create a project, for example `ibhl`. You can turn Google Analytics off.
2. Open **Authentication**, select **Get started**, and turn on **Google** as a sign-in provider.
3. In **Authentication**, open **Settings**, then **Authorized domains**, and add the site's address: `semyonkl.github.io`. Add `ibhl.github.io` too if you plan to move there.
4. Open **Firestore Database** and create a database in **production mode**. Pick a European region. The region can't be changed later.

## 2. Add the permission rules

1. In **Firestore Database**, open the **Rules** tab.
2. Replace everything there with the contents of [`firestore.rules`](../firestore.rules).
3. Select **Publish**.

Do this again whenever `firestore.rules` changes. Publishing the site doesn't update the rules.

## 3. Make yourself the first admin

1. In **Firestore Database**, open the **Data** tab and select **Start collection**.
2. Collection ID: `members`.
3. Document ID: your Google account email, **all in lowercase**.
4. Add these fields, then save:

| Field | Type | Value |
|---|---|---|
| `name` | string | Your name |
| `role` | string | `admin` |
| `teamIds` | array | leave empty |

## 4. Connect the site

1. In **Project settings**, under **Your apps**, add a **Web** app. Skip Firebase Hosting.
2. Firebase shows a `firebaseConfig` block. Copy it into [`js/firebase-config.js`](../js/firebase-config.js) in place of `null`:

```js
export const firebaseConfig = {
  apiKey: '…',
  authDomain: '…',
  projectId: '…',
  appId: '…',
};
```

3. Commit and push to `main`. These values are meant to be public. The rules from step 2 are what protect the data.

## 5. Set up the league

1. Open the site and sign in with your admin account.
2. Create the first season, then add teams, players and games under **Admin**.
3. Under **People**, give captains and other admins access using their Google account email.

## Moving to ibhl.github.io

1. Create a free GitHub organization named `ibhl` at [github.com/organizations/plan](https://github.com/organizations/plan), if the name is still available.
2. In this repository, open **Settings**, then **Transfer ownership**, and move it to `ibhl`.
3. Rename the repository to exactly `ibhl.github.io`.
4. In **Settings**, then **Pages**, check that the source is **GitHub Actions**.
5. In the **Actions** tab, run **Test and deploy** once.
6. Check that `ibhl.github.io` is in Firebase's authorized domains (step 1.3).

No code changes are needed. The old address stops working, so share the new one.

## Good to know

- **Free limits:** Firebase allows 50,000 reads a day. A first visit uses about 70 in a season of 10 teams and 60 games, and repeat visits use fewer.
- **Locking results:** captains can correct a result until an admin locks the game.
- **Lost access:** admins can't change their own access. If the only admin loses their account, repeat step 3 with a new email.
