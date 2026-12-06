import React, { useState } from "react";
import MenuOutlined from "@ant-design/icons/MenuOutlined";
import UserOutlined from "@ant-design/icons/UserOutlined";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import Cookies from "js-cookie";
import LocationLoader from "../../../components/LocationLoader";

const Drawer = dynamic(() => import("antd/lib/drawer"), {
  ssr: false,
  loading: ({ error, retry }) => (
    <div className={error ? "route-loading" : "route-loading route-loading--indicator"}>
      {error ? <button type="button" onClick={retry}>Try opening topics again</button> : <LocationLoader inline label="Opening topics" />}
    </div>
  ),
});
const AVATAR_UPDATED_EVENT = "geo-avatar-updated";

function getAvatarStorageKey(userId) {
  return `geoAvatar:${userId || "guest"}`;
}

const NavBar = ({ menu, menuReady = true, title = "Geo Tagging" }) => {
  const [visible, setVisible] = useState(null);
  const [username, setUsername] = useState("User");
  const [designation, setDesignation] = useState("User");
  const [userId, setUserId] = useState("guest");
  const [avatarSrc, setAvatarSrc] = useState("");

  React.useEffect(() => {
    if (typeof window === "undefined") return;

    setUsername(Cookies.get("username") || "User");
    setDesignation(Cookies.get("designation") || "User");
    setUserId(Cookies.get("id") || "guest");
  }, []);

  React.useEffect(() => {
    const syncAvatar = () => {
      if (typeof window === "undefined") return;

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
    <nav className="navbar">
      <div className="navbar-brand">
        <button
          className="menu navbar-menu-toggle"
          type="button"
          aria-label="Open topics"
          aria-haspopup="dialog"
          aria-expanded={visible === true}
          disabled={!menuReady}
          onClick={() => setVisible(true)}
        >
          <MenuOutlined />
        </button>
        {visible !== null && (
          <Drawer
            title="Topics"
            placement="left"
            onClose={() => setVisible(false)}
            open={visible}
            width={280}
            bodyStyle={{ padding: 0 }}
          >
            <div className="mobile-drawer-content">
              <div className="mobile-drawer-menu" onClick={(event) => {
                if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.target.closest(".sidebar-navigation-item")) {
                  setVisible(false);
                }
              }}>{menu}</div>

              <div className="mobile-drawer-profile">
                {avatarSrc ? (
                  <Image
                    src={avatarSrc}
                    alt={`${username} avatar`}
                    width={44}
                    height={44}
                    className="sidebar-profile-avatar"
                    unoptimized
                  />
                ) : (
                  <div className="sidebar-profile-avatar sidebar-profile-avatar-fallback">
                    {username.charAt(0).toUpperCase() || <UserOutlined />}
                  </div>
                )}

                <div className="sidebar-profile-text">
                  <p className="sidebar-profile-name">{username}</p>
                  <p className="sidebar-profile-role">{designation}</p>
                </div>
              </div>
            </div>
          </Drawer>
        )}
        <Link href="/" prefetch={false}>
          <Image
            src="/logo.jpg"
            width={80}
            height={80}
            className="logo rounded-full"
            alt="logo"
          />
        </Link>

        <h1 className="text-center ml-4 mt-2 text-lg text-blue-700 hidden lg:block">{title}</h1>
      </div>

      <div className="navbar-user">
        {avatarSrc ? (
          <Image
            src={avatarSrc}
            alt={`${username} avatar`}
            width={44}
            height={44}
            className="sidebar-profile-avatar"
            unoptimized
          />
        ) : (
          <div className="sidebar-profile-avatar sidebar-profile-avatar-fallback">
            {username.charAt(0).toUpperCase() || <UserOutlined />}
          </div>
        )}

        <div className="navbar-user-text">
          <p className="navbar-user-name">{username}</p>
          <p className="navbar-user-role">{designation}</p>
        </div>
      </div>
    </nav>
  );
};

export default NavBar;
