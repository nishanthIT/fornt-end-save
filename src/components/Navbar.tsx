// import { useState } from "react";
// import { Link, useNavigate } from "react-router-dom";
// import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
// import { Button } from "@/components/ui/button";
// import { Grid, Box, Users, Store, Menu, Sun, Moon, UserCircle, LogOut } from "lucide-react";
// import { useTheme } from "@/components/ThemeProvider";
// import { useAuth } from "@/contexts/AuthContext";

// export const Navbar = () => {
//   const [open, setOpen] = useState(false);
//   const { theme, setTheme } = useTheme();
//   const { user, logout } = useAuth();
//   const navigate = useNavigate();

//   const adminNavItems = [
//     { icon: Grid, label: "Dashboard", path: "/" },
//     { icon: Box, label: "Products", path: "/products" },
//     { icon: Store, label: "Shops", path: "/shops" },
//     { icon: Users, label: "Customers", path: "/customers" },
//     { icon: UserCircle, label: "Employees", path: "/employees" },
//   ];

//   const employeeNavItems = [
//     { icon: Grid, label: "Dashboard", path: "/employee-dashboard" },
//     { icon: Box, label: "Products", path: "/products" },
//     { icon: Store, label: "Shops", path: "/shops" },
//   ];

//   const navItems = user?.role === "admin" ? adminNavItems : employeeNavItems;

//   const handleLogout = () => {
//     logout();
//     navigate("/login");
//   };

//   const NavContent = () => (
//     <div className="flex flex-col md:flex-row gap-4">
//       {navItems.map((item) => (
//         <Link
//           key={item.label}
//           to={item.path}
//           className="flex items-center gap-2 text-gray-700 hover:text-gray-900 dark:text-gray-300 dark:hover:text-gray-100"
//           onClick={() => setOpen(false)}
//         >
//           <item.icon className="h-5 w-5" />
//           <span>{item.label}</span>
//         </Link>
//       ))}
//     </div>
//   );

//   if (!user) return null;

//   return (
//     <nav className="border-b dark:border-gray-800">
//       <div className="container mx-auto px-4 h-16 flex items-center justify-between">
//         <Link to={user.role === "admin" ? "/" : "/employee-dashboard"} className="text-xl font-bold">
//           {user.role === "admin" ? "Admin Dashboard" : "Employee Dashboard"}
//         </Link>

//         <div className="flex items-center gap-4">
//           {/* Desktop Navigation */}
//           <div className="hidden md:flex gap-6">
//             <NavContent />
//           </div>

//           {/* Theme Toggle */}
//           <Button
//             variant="ghost"
//             size="icon"
//             onClick={() => setTheme(theme === "light" ? "dark" : "light")}
//           >
//             {theme === "light" ? (
//               <Moon className="h-5 w-5" />
//             ) : (
//               <Sun className="h-5 w-5" />
//             )}
//           </Button>

//           {/* Logout Button */}
//           <Button variant="ghost" size="icon" onClick={handleLogout}>
//             <LogOut className="h-5 w-5" />
//           </Button>

//           {/* Mobile Navigation */}
//           <Sheet open={open} onOpenChange={setOpen}>
//             <SheetTrigger asChild className="md:hidden">
//               <Button variant="ghost" size="icon">
//                 <Menu className="h-6 w-6" />
//               </Button>
//             </SheetTrigger>
//             <SheetContent>
//               <div className="mt-6">
//                 <NavContent />
//               </div>
//             </SheetContent>
//           </Sheet>
//         </div>
//       </div>
//     </nav>
//   );
// };

import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Grid, Box, Users, Store, Menu, UserCircle, LogOut, AlertTriangle, Image, Newspaper, MonitorPlay, ListTree, ShieldCheck } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

export const Navbar = () => {
  const [open, setOpen] = useState(false);
  const { user, logout, can } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isAdmin = user?.userType === "ADMIN";

  // A mobile drawer must not cover the sidebar after widening the window.
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeDrawerOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false);
    };
    desktop.addEventListener("change", closeDrawerOnDesktop);
    return () => desktop.removeEventListener("change", closeDrawerOnDesktop);
  }, []);

  // Mirrors the API's company permissions; hiding items is convenience only.
  const navItems = [
    isAdmin
      ? { icon: Grid, label: "Dashboard", path: "/" }
      : { icon: Grid, label: "Dashboard", path: "/employee-dashboard" },
    (can("catalog.read") || can("new_products.manage")) && { icon: Box, label: "Products", path: "/products" },
    isAdmin && { icon: Box, label: "Unused Products", path: "/products/unused" },
    can("shops.manage") && { icon: Store, label: "Cash & Carry", path: "/shops" },
    can("customers.view") && { icon: Store, label: "Customer Supermarkets", path: "/supermarkets" },
    can("customers.view") && { icon: Users, label: "Customers", path: "/customers" },
    can("staff.manage") && { icon: UserCircle, label: "Company Staff", path: "/employees" },
    can("list_items.manage") && { icon: ListTree, label: "Items in User List", path: "/items-in-user-list" },
    can("price_reports.review") && { icon: AlertTriangle, label: "Price Corrections", path: "/price-corrections" },
    isAdmin && { icon: ShieldCheck, label: "Security Center", path: "/security" },
    isAdmin && { icon: Store, label: "Supplier Scraping", path: "/supplier-scraping" },
    isAdmin && { icon: AlertTriangle, label: "Reported Chats", path: "/moderation" },
    isAdmin && { icon: Image, label: "Promotions", path: "/promotions" },
    isAdmin && { icon: MonitorPlay, label: "Advertisements", path: "/advertisements" },
    isAdmin && { icon: Newspaper, label: "News", path: "/news" },
  ].filter(Boolean) as { icon: typeof Grid; label: string; path: string }[];

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  // Use the most specific section so Products and Unused Products never both
  // appear selected. Detail URLs retain their parent section's highlight.
  const activePath = pathname.startsWith("/product/") ? "/products"
    : pathname.startsWith("/shop/") ? "/shops"
    : navItems.filter(item => pathname === item.path || (item.path !== "/" && pathname.startsWith(`${item.path}/`)))
      .sort((a, b) => b.path.length - a.path.length)[0]?.path;

  if (!user) return null;

  return (
    <>
    <aside aria-label="Desktop navigation" className="fixed inset-y-0 left-0 z-40 hidden h-dvh w-64 flex-col border-r border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:flex">
      <Link to={isAdmin ? "/" : "/employee-dashboard"} className="flex shrink-0 items-center gap-3 border-b border-gray-200 px-5 py-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 dark:border-gray-800">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900" aria-hidden="true">
          <Grid className="h-5 w-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-lg font-bold text-gray-900 dark:text-white">Paymi</span>
          <span className="block text-xs text-gray-500 dark:text-gray-400">{isAdmin ? "Admin Dashboard" : "Company Staff Dashboard"}</span>
        </span>
      </Link>
      <nav aria-label="Main navigation" className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 py-4">
        {navItems.map(item => (
          <Link
            key={item.path}
            to={item.path}
            aria-current={activePath === item.path ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${activePath === item.path
              ? "bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900"
              : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white"}`}
          >
            <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0">{item.label}</span>
          </Link>
        ))}
      </nav>
      <div className="shrink-0 border-t border-gray-200 p-3 dark:border-gray-800">
        <p className="truncate px-3 pb-2 text-xs text-gray-500 dark:text-gray-400" title={user.email}>{user.email}</p>
        <Button variant="ghost" onClick={handleLogout} className="w-full justify-start gap-3 text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800">
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Logout
        </Button>
      </div>
    </aside>
    <nav className="fixed top-0 left-0 right-0 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 z-50 shadow-sm lg:hidden">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Logo/Brand */}
          <div className="flex items-center">
            <Link 
              to={user.userType === "ADMIN" ? "/" : "/employee-dashboard"} 
              className="text-lg sm:text-xl font-bold transition-colors duration-200"
              style={{ color: '#ffffff' }}
            >
              <span className="hidden sm:inline">
                {user.userType === "ADMIN" ? "Admin Dashboard" : "Company Staff Dashboard"}
              </span>
              <span className="sm:hidden">
                {user.userType === "ADMIN" ? "Admin" : "Staff"}
              </span>
            </Link>
          </div>

          {/* Right side buttons */}
          <div className="flex items-center space-x-2">
            {/* Mobile Navigation */}
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild className="lg:hidden">
                <Button 
                  variant="ghost" 
                  size="icon"
                  className="text-gray-700 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-300"
                >
                  <Menu className="h-6 w-6" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-72 sm:w-80">
                <div className="flex flex-col space-y-4">
                  <div className="flex items-center justify-between pt-4 pb-2 border-b border-gray-200 dark:border-gray-700">
                    <h2 className="text-lg font-semibold navbar-dark-text" style={{ color: '#000000' }}>
                      Navigation
                    </h2>
                  </div>
                  <div className="flex flex-col space-y-3">
                    {navItems.map((item) => (
                      <Link
                        key={item.label}
                        to={item.path}
                        className="flex items-center gap-3 px-3 py-2 text-sm font-medium hover:bg-gray-100 rounded-md transition-colors duration-200"
                        onClick={() => setOpen(false)}
                        style={{ color: '#000000' }}
                      >
                        <item.icon className="h-5 w-5" style={{ color: '#000000' }} />
                        <span style={{ color: '#000000' }}>{item.label}</span>
                      </Link>
                    ))}
                    
                    {/* Logout Button in Mobile Menu */}
                    <div className="pt-2 border-t border-gray-200 dark:border-gray-700">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          handleLogout();
                          setOpen(false);
                        }}
                        className="flex items-center gap-3 px-3 py-2 text-sm font-medium hover:bg-gray-100 rounded-md transition-colors duration-200 w-full justify-start"
                        style={{ color: '#000000' }}
                      >
                        <LogOut className="h-5 w-5" style={{ color: '#000000' }} />
                        <span style={{ color: '#000000' }}>Logout</span>
                      </Button>
                    </div>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </nav>
    </>
  );
};
