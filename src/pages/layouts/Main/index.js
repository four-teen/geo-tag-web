import { useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/router";
import CompassOutlined from "@ant-design/icons/CompassOutlined";
import DashboardOutlined from "@ant-design/icons/DashboardOutlined";
import EnvironmentOutlined from "@ant-design/icons/EnvironmentOutlined";
import FileTextOutlined from "@ant-design/icons/FileTextOutlined";
import HistoryOutlined from "@ant-design/icons/HistoryOutlined";
import HeartOutlined from "@ant-design/icons/HeartOutlined";
import HomeOutlined from "@ant-design/icons/HomeOutlined";
import ImportOutlined from "@ant-design/icons/ImportOutlined";
import LogoutOutlined from "@ant-design/icons/LogoutOutlined";
import QrcodeOutlined from "@ant-design/icons/QrcodeOutlined";
import ReadOutlined from "@ant-design/icons/ReadOutlined";
import SettingOutlined from "@ant-design/icons/SettingOutlined";
import TagsOutlined from "@ant-design/icons/TagsOutlined";
import TeamOutlined from "@ant-design/icons/TeamOutlined";
import UserOutlined from "@ant-design/icons/UserOutlined";
import NavBar from "../../components/NavBar/NavBar";
import Footer from "../../components/Footer";
import SideBar from "../../components/SideBar/SideBar";
import { filterMenuByAccess, getRoleLabel, getUserRole, USER_ROLES } from "../../../utils/access";

const sharedRoles = [
  USER_ROLES.ADMIN,
  USER_ROLES.STAFF,
  USER_ROLES.VOTER_EDITOR,
  USER_ROLES.MUNICIPAL_STAFF,
  USER_ROLES.VIEWER,
];

const baseMenu = [
  {
    key: "overview-group",
    label: "Overview",
    children: [
      {
        label: "Dashboard",
        key: "/dashboard",
        primaryLabel: "Dashboard",
        icon: <DashboardOutlined />,
        allowedRoles: [USER_ROLES.ADMIN],
      },
      {
        label: "Dashboard",
        key: "/staff/dashboard",
        primaryLabel: "Dashboard",
        icon: <DashboardOutlined />,
        allowedRoles: [USER_ROLES.STAFF, USER_ROLES.VOTER_EDITOR],
      },
      {
        label: "Dashboard",
        key: "/municipal/dashboard",
        primaryLabel: "Dashboard",
        icon: <DashboardOutlined />,
        allowedRoles: [USER_ROLES.MUNICIPAL_STAFF],
      },
      {
        label: "Dashboard",
        key: "/viewer/dashboard",
        primaryLabel: "Dashboard",
        icon: <DashboardOutlined />,
        allowedRoles: [USER_ROLES.VIEWER],
      },
    ],
  },
  {
    key: "operations-group",
    label: "Core operations",
    children: [
      {
        label: "Voter Masterlist",
        key: "/voters",
        primaryLabel: "Voters",
        icon: <TeamOutlined />,
        allowedRoles: sharedRoles,
      },
      {
        label: "Voter Map",
        key: "/voter-map",
        primaryLabel: "Voter Map",
        icon: <CompassOutlined />,
        allowedRoles: sharedRoles,
      },
      {
        label: "Households",
        key: "/households",
        primaryLabel: "Households",
        icon: <HomeOutlined />,
        allowedRoles: sharedRoles,
      },
      {
        label: "QR Reader",
        key: "/qr-reader",
        icon: <QrcodeOutlined />,
        allowedRoles: sharedRoles,
      },
      {
        label: 'Reports',
        key: '/reports',
        icon: <FileTextOutlined />,
        allowedRoles: [USER_ROLES.ADMIN],
      },
      {
        label: "Voter Imports",
        key: "/voter-imports",
        icon: <ImportOutlined />,
        hidden: true,
        allowedRoles: [USER_ROLES.ADMIN],
      },
      {
        label: "Locations & Precincts",
        key: "/barangays",
        icon: <EnvironmentOutlined />,
        allowedRoles: sharedRoles,
      },
    ],
  },
  {
    key: "reference-group",
    label: "Reference data",
    children: [
      {
        label: "Tribes",
        key: "/tribes",
        icon: <TagsOutlined />,
        allowedRoles: sharedRoles,
      },
      {
        label: "Religions",
        key: "/religions",
        icon: <ReadOutlined />,
        allowedRoles: sharedRoles,
      },
      {
        label: "Assistance",
        key: "/assistance",
        icon: <HeartOutlined />,
        allowedRoles: sharedRoles,
      },
    ],
  },
  {
    key: "administration-group",
    label: "Administration",
    children: [
      {
        label: "User Accounts",
        key: "/account",
        icon: <UserOutlined />,
        allowedRoles: [USER_ROLES.ADMIN],
      },
      {
        label: "Staff Activity Log",
        key: "/activity-logs",
        icon: <HistoryOutlined />,
        allowedRoles: [USER_ROLES.ADMIN],
      },
    ],
  },
  {
    key: "device-settings-group",
    label: "Device settings",
    children: [
      {
        label: "Bluetooth Settings",
        key: "/bluetooth-settings",
        icon: <SettingOutlined />,
        allowedRoles: sharedRoles,
      },
    ],
  },
  {
    key: "session-group",
    label: "Session",
    children: [
      {
        label: "Sign Out",
        key: "/logout",
        icon: <LogoutOutlined />,
      },
    ],
  },
];

function subscribeToSession(changed) {
  window.addEventListener("focus", changed);
  return () => window.removeEventListener("focus", changed);
}

const Main = ({ children }) => {
  const { pathname } = useRouter();
  const role = useSyncExternalStore(subscribeToSession, getUserRole, () => null);
  const menuItems = useMemo(() => role ? filterMenuByAccess(baseMenu, role) : [], [role]);
  const currentPath = pathname === "/recipients" ? "/voters" : pathname;
  const navTitle = getRoleLabel(role);
  return (
    <div className="App">
      <NavBar title={navTitle} />
      <div className="app-layout">
        <SideBar menu={menuItems} currentPath={currentPath} />
        <div className="content p-2">{children}</div>
      </div>
      <Footer menu={menuItems} currentPath={currentPath} />
    </div>
  );
};

export default Main;
