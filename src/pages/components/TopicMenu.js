import Link from "next/link";
import { useRouter } from "next/router";
import { clearSessionCookies } from "../../utils/access";

const TopicMenu = ({ menu = [] }) => {
  const router = useRouter();

  const signOut = () => {
    clearSessionCookies();
    router.push("/");
  };

  return (
    <nav className="sidebar-navigation" aria-label="Topics">
      {menu.map((group) => (
        <div className="sidebar-navigation-group" key={group.key}>
          <p className="sidebar-navigation-heading">{group.label}</p>
          <ul>
            {group.children.map((item) => (
              <li key={item.key}>
                {item.key === "/logout" ? (
                  <button className="sidebar-navigation-item sidebar-navigation-sign-out" type="button" onClick={signOut}>
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ) : (
                  <Link
                    href={item.key}
                    className="sidebar-navigation-item"
                    aria-current={router.pathname === item.key ? "page" : undefined}
                    prefetch={item.key === "/voter-map"}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
};

export default TopicMenu;
