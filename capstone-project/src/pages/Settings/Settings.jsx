import { useState, useEffect } from "react"
import "./settings.css"
import { useNavigate } from "react-router"
import {Info, LockKeyhole, User, Bell, Plus } from "lucide-react";
import Account from "../../components/AccountSettings/Account"
import PrivacySettings from "../../components/PrivacySettings/PrivacySettings"
import LowStockSettings from "../../components/LowStockSettings/LowStock"
import AboutSettings from "../../components/AboutSettings/AboutSettings"
import RhuManagement from "../RhuManagement/RhuManagement"

import { auth, db, doc, getDoc } from "../../firebase-config"
import { onAuthStateChanged } from "firebase/auth";

// Settings page: side menu that switches between the settings sections
function Settings(){
    const navigate = useNavigate();
    const [activePage, setActivePage] = useState("account");
    const [userRole, setUserRole] = useState(null);
    const isHealth = userRole === "health";

   // reads the signed-in user's role (users/{email}) so the Low Stock tab shows for health users only
   useEffect(() => {
       const unsubscribe = onAuthStateChanged(auth, async (user) => {
           if (!user) {
               setUserRole(null);
               return;
           }

           const userDocRef = doc(db, "users", user.email);
           const userDocSnap = await getDoc(userDocRef);
           if (userDocSnap.exists()) {
               setUserRole(userDocSnap.data().role);
           }
       });

       return () => unsubscribe();
   }, []);
    
    return(
    <>
   

<div className="settings-container">
    <div id="settings-nav">

        <h1>Settings</h1>

        <div id="account-field" 
        onClick={() => setActivePage("account")} 
        className={activePage === "account" ? "selected" : ""}
         >
        <User size={18} strokeWidth={1.75} />
        <h4>Account</h4>
        </div>

        <div id="privacy-field" 
        onClick={() => setActivePage("privacy")} 
        className={activePage === "privacy" ? "selected" : ""}
         >
        <LockKeyhole size={18} strokeWidth={1.75} />
        <h4>Privacy & Security</h4>
        </div>

        <div id="addRhu-field" 
        onClick={() => setActivePage("addRhu")} 
        className={activePage === "addRhu" ? "selected" : ""}
         >
        <Plus size={18} strokeWidth={1.75} />
        <h4>RHU Management</h4>
        </div>

        {isHealth && (
        <div id="notif-field" 
        onClick={() => setActivePage("notifications")} 
        className={activePage === "notifications" ? "selected" : ""}
         >
        <Bell size={18} strokeWidth={1.75} />
        <h4>Low Stock</h4>
        </div>
        )}

        <div id="about-field" 
        onClick={() => setActivePage("about")} 
        className={activePage === "about" ? "selected" : ""}
         >
        <Info size={18} strokeWidth={1.75} />
        <h4>About</h4>
        </div>
  
        
    </div>

    <div id="settings-content">
        {activePage === "account" && <Account />}
        {activePage === "privacy" && <PrivacySettings />}
        {activePage === "addRhu" && <RhuManagement />}
        {activePage === "notifications" && isHealth && <LowStockSettings/>}
        {activePage === "about" && <AboutSettings />}
    </div>

     </div>

    
    
    </>
    )
}

export default Settings;
