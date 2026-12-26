export class StoreError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** Plain-language text for anything a store call can throw. */
export function describeError(error) {
  if (error instanceof StoreError) return error.message;
  switch (error?.code) {
    case 'permission-denied':
      return 'You don’t have permission to do that, or the game was locked. Nothing was saved.';
    case 'unavailable':
    case 'deadline-exceeded':
    case 'auth/network-request-failed':
      return 'Can’t reach the league database. Check your connection and try again.';
    case 'resource-exhausted':
      return 'The free daily limit was reached. Try again tomorrow.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This web address isn’t allowed to sign in yet. An admin needs to add it in Firebase.';
    default:
      return 'Something went wrong and nothing was saved. Try again.';
  }
}
