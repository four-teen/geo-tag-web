import { useEffect, useId, useRef, useState } from "react";
import CloseOutlined from "@ant-design/icons/CloseOutlined";
import EllipsisOutlined from "@ant-design/icons/EllipsisOutlined";
import Link from "next/link";
import { useRouter } from "next/router";
import TopicMenu from "../TopicMenu";
import styles from "../../../styles/FooterNavigation.module.css";

const Footer = ({ menu = [], currentPath }) => {
  const { events } = useRouter();
  const footerRef = useRef(null);
  const dialogRef = useRef(null);
  const dialogId = useId();
  const headingId = useId();
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const closeOnNavigation = () => dialogRef.current?.close();
    events.on("routeChangeStart", closeOnNavigation);
    return () => events.off("routeChangeStart", closeOnNavigation);
  }, [events]);

  useEffect(() => {
    if (!moreOpen || !footerRef.current || typeof ResizeObserver !== "function") return;

    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === 0) dialogRef.current?.close();
    });
    observer.observe(footerRef.current);
    return () => observer.disconnect();
  }, [moreOpen]);

  if (!menu.length) return null;

  const primary = menu.flatMap(({ children }) => children.filter(({ primaryLabel }) => primaryLabel));
  const more = menu
    .map((group) => ({ ...group, children: group.children.filter(({ primaryLabel }) => !primaryLabel) }))
    .filter(({ children }) => children.length > 0);
  const isMorePage = more.some(({ children }) => children.some(({ key }) => key === currentPath));

  const closeMore = () => dialogRef.current.close();

  const openMore = () => {
    dialogRef.current.showModal();
    setMoreOpen(true);
  };

  return (
    <footer ref={footerRef} className={styles.footer}>
      <nav className={styles.tabs} aria-label="Main navigation">
        {primary.map(({ key, primaryLabel, icon }) => (
          <Link key={key} href={key} prefetch={key === "/voter-map"} className={styles.tab}
            aria-current={key === currentPath ? "page" : undefined}>
            <span className={styles.tabIcon} aria-hidden="true">{icon}</span>
            <span>{primaryLabel}</span>
          </Link>
        ))}
        <button type="button" className={styles.tab} aria-haspopup="dialog"
          aria-controls={dialogId} aria-expanded={moreOpen} data-active={isMorePage ? "true" : undefined} onClick={openMore}>
          <span className={styles.tabIcon} aria-hidden="true"><EllipsisOutlined /></span>
          <span>More</span>
        </button>
      </nav>
      <dialog ref={dialogRef} id={dialogId} className={styles.dialog} aria-labelledby={headingId}
        onClose={() => setMoreOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) closeMore(); }}>
        <div className={styles.sheet}>
          <header className={styles.sheetHeader}>
            <h2 id={headingId}>More pages</h2>
            <button type="button" className={styles.close} aria-label="Close More pages" onClick={closeMore}>
              <CloseOutlined />
            </button>
          </header>
          <TopicMenu menu={more} currentPath={currentPath} onNavigate={closeMore} />
        </div>
      </dialog>
    </footer>
  );
};

export default Footer;
