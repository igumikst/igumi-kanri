// ログイン中の人の情報を、どの画面からでも読めるようにするための入れ物。
// me: { id, display_name, role: "admin" | "staff", page_access } 。ログインなしで開いているときは null
import { createContext, useContext } from "react";

export const AuthContext = createContext({ me: null, signOut: null });

export const useAuth = () => useContext(AuthContext);
