const SideBar = ({ menu }) => {
  return (
    <aside className="sidebar">
      <div className="sidebar-inner">
        <div className="sidebar-menu">{menu}</div>
        <div className="sidebar-fade" />
      </div>
    </aside>
  );
};

export default SideBar;
