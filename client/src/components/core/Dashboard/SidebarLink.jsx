
import {
  VscAccount, VscAdd, VscDashboard, VscMortarBoard, VscSettingsGear, VscVm,
} from "react-icons/vsc";

import { NavLink, matchPath, useLocation } from "react-router-dom";

const icons = { VscAccount, VscAdd, VscDashboard, VscMortarBoard, VscSettingsGear, VscVm };

const SidebarLink = ({ link,iconName}) => {
  const Icon = icons[iconName];
  const location = useLocation();

  // console.log(link.name,Icon)
  const matchRoute = (route) => {
    return matchPath({ path: route }, location.pathname);
  };
  return (
    <NavLink
      to={link.path}
      className={` relative px-8 py-2 text-sm font-medium ${matchRoute(link.path) ? " bg-yellow-800 text-yellow-100" : " bg-opacity-0"}`}
    >
      <span
        className={`absolute left-0 top-0 h-full w-[0.2rem] bg-yellow-50 ${matchRoute(link.path) ? " opacity-100" : " opacity-0"}`}
      ></span>
    <div className=" flex items-center gap-x-2">
        <Icon/> 
        <span>{link.name}</span>
    </div>
    </NavLink>
  );
};

export default SidebarLink;
