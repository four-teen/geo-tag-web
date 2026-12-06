import Link from "next/link";
import { useRouter } from "next/router";
import { clearSessionCookies } from "../../utils/access";
import styles from "../../styles/FooterNavigation.module.css";

const TopicMenu = ({ menu = [], currentPath, onNavigate, sidebar = false }) => {
  const router = useRouter();
  const itemClass = sidebar ? "sidebar-navigation-item" : styles.row;
  const signOutClass = sidebar ? "sidebar-navigation-sign-out" : styles.signOut;

  const signOut = () => {
    onNavigate?.();
    clearSessionCookies();
    void router.push("/");
  };

  return (
    <nav className={sidebar ? "sidebar-navigation" : styles.menu}
      aria-label={sidebar ? "Main navigation" : "Additional navigation"}>
      {menu.map((group) => (
        <section className={sidebar ? "sidebar-navigation-group" : styles.group} key={group.key} aria-label={group.label}>
          <h3 className={sidebar ? "sidebar-navigation-heading" : undefined}>{group.label}</h3>
          <ul>
            {group.children.map((item) => (
              <li key={item.key}>
                {item.key === "/logout" ? (
                  <button className={`${itemClass} ${signOutClass}`} type="button" onClick={signOut}>
                    <span aria-hidden="true">{item.icon}</span>
                    <span>{item.label}</span>
                  </button>
                ) : (
                  <Link
                    href={item.key}
                    className={itemClass}
                    aria-current={currentPath === item.key ? "page" : undefined}
                    prefetch={sidebar && item.key === "/voter-map"}
                    onClick={(event) => {
                      if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) onNavigate?.();
                    }}
                  >
                    <span aria-hidden="true">{item.icon}</span>
                    <span>{item.label}</span>
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
};

export default TopicMenu;
