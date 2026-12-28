/**
 * firebase-config.js — Optional built-in Firebase Web App config for PaceFlow Cloud Sync.
 *
 * HOW TO ENABLE 1-TAP GOOGLE & EMAIL SYNC FOR YOURSELF + ALL FRIENDS:
 * 1. Create a free Firebase project in the Firebase Console.
 * 2. Enable Authentication -> Sign-in method -> Google AND Email/Password.
 * 3. Enable Cloud Firestore and set security rules so each user only accesses their own data:
 *      rules_version = '2';
 *      service cloud.firestore {
 *        match /databases/{database}/documents {
 *          match /users/{userId}/{document=**} {
 *            allow read, write: if request.auth != null && request.auth.uid == userId;
 *          }
 *        }
 *      }
 * 4. Add your hosting domain under Authentication -> Settings -> Authorized domains.
 * 5. Register a Web App in Project Settings and paste your firebaseConfig object below
 *    (replacing null), OR paste the JSON directly inside PaceFlow -> Cloud Sync.
 */

export const DEFAULT_FIREBASE_CONFIG = null;
