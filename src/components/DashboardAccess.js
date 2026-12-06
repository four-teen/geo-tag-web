import Router, { useRouter } from "next/router";
import { useEffect, useState } from "react";
import { Auth } from "../pages/api/auth";
import LocationLoader from "./LocationLoader";

export default function DashboardAccess({ children }) {
  const { isReady, pathname } = useRouter();
  const [authorizedPath, setAuthorizedPath] = useState(null);

  useEffect(() => {
    if (!isReady) return;
    let active = true;
    Auth(pathname).then((destination) => {
      if (!active) return;
      if (destination === pathname) setAuthorizedPath(pathname);
      else void Router.replace(destination);
    });
    return () => { active = false; };
  }, [isReady, pathname]);

  return authorizedPath === pathname ? children : <LocationLoader label="Checking dashboard access" />;
}
