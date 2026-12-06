import TopicMenu from "../TopicMenu";

const SideBar = ({ menu = [], currentPath }) => {
  if (!menu.length) return null;

  return (
    <aside className="sidebar">
      <TopicMenu menu={menu} currentPath={currentPath} sidebar />
    </aside>
  );
};

export default SideBar;
