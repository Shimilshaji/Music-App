// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyAfWf2_CyoCEF6WMn6htCZXg0efs_nwefg",
  authDomain: "sonaro-384b1.firebaseapp.com",
  projectId: "sonaro-384b1",
  storageBucket: "sonaro-384b1.firebasestorage.app",
  messagingSenderId: "250954595440",
  appId: "1:250954595440:web:eb9be15804560296ebc8b5"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);// Paste your Firebase web app settings in place of null (Firebase console > Project settings > Your apps).
// Until then the app opens without a login page.
export const FIREBASE_CONFIG = null;
