import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import Cookies from "js-cookie";
import { APP_NAME } from "../../../utils/appName";
const AVATAR_UPDATED_EVENT = "geo-avatar-updated";

function getAvatarStorageKey(userId) {
  return `geoAvatar:${userId || "guest"}`;
}

const NavBar = ({ title = "User" }) => {
  const [username, setUsername] = useState("User");
  const [designation, setDesignation] = useState("");
  const [userId, setUserId] = useState("guest");
  const [avatarSrc, setAvatarSrc] = useState("");

  useEffect(() => {
    setUsername(Cookies.get("username") || "User");
    setDesignation(Cookies.get("designation") || "");
    setUserId(Cookies.get("id") || "guest");
  }, []);

  useEffect(() => {
    const syncAvatar = () => {
      const saved = window.localStorage.getItem(getAvatarStorageKey(userId));
      setAvatarSrc(saved || Cookies.get("avatar_url") || "");
    };

    syncAvatar();
    window.addEventListener("storage", syncAvatar);
    window.addEventListener(AVATAR_UPDATED_EVENT, syncAvatar);

    return () => {
      window.removeEventListener("storage", syncAvatar);
      window.removeEventListener(AVATAR_UPDATED_EVENT, syncAvatar);
    };
  }, [userId]);

  return (
    <header className="navbar">
      <Link className="navbar-brand" href="/" prefetch={false}>
        <Image src="/logo.jpg" width={44} height={44} className="navbar-logo" alt="" />
        <span>{APP_NAME}</span>
      </Link>

      <div className="navbar-user">
        {avatarSrc ? (
          <Image
            src={avatarSrc}
            alt=""
            width={44}
            height={44}
            className="navbar-avatar"
            unoptimized
          />
        ) : (
          <div className="navbar-avatar navbar-avatar-fallback" aria-hidden="true">
            {username.charAt(0).toUpperCase()}
          </div>
        )}

        <div className="navbar-user-text">
          <p className="navbar-user-name">{username}</p>
          <p className="navbar-user-role">{designation || title}</p>
        </div>
      </div>
    </header>
  );
};

export default NavBar;
