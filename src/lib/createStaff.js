import { initializeApp, deleteApp } from "firebase/app";
import { connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, initializeAuth, inMemoryPersistence } from "firebase/auth";
import { connectDatabaseEmulator, getDatabase, ref, set } from "firebase/database";
import { auth, localMode } from "./firebaseClient";

// Keep the administrator signed in while Firebase creates a separate staff session.
export async function createStaff(email, password, {role,toko,name}) {
  if (!auth.currentUser || !["admin","picadmin"].includes(role)) throw new Error("Invalid staff request");
  const app = initializeApp(auth.app.options, "staff-" + crypto.randomUUID());
  try {
    const secondary = initializeAuth(app, {persistence:inMemoryPersistence});
    const db = getDatabase(app);
    if (localMode) {
      connectAuthEmulator(secondary,"http://127.0.0.1:9099",{disableWarnings:true});
      connectDatabaseEmulator(db,"127.0.0.1",9000);
    }
    const {user} = await createUserWithEmailAndPassword(secondary,email,password);
    try {
      await set(ref(db,"profiles/" + user.uid),{email:user.email,name,role,toko,active:false});
    } catch (error) {
      await deleteUser(user);
      throw error;
    }
  } finally {
    await deleteApp(app);
  }
}
