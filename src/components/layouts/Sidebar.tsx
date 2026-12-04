import { useState, useEffect, FC, useMemo, useCallback, memo, useRef } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronLeft, ChevronRight, ListMinus, Printer, ArrowRight, X, Plus } from "lucide-react";
import { usePurchaseSettings } from "@/context/PurchaseContext";
import type { SidebarLink, SubItem, SubGroup, SubLink } from "@/utils/constants";
import { employeeApi } from "@/services/api/employee";
import { apiClient } from "@/services/api/apiClient";
import { ENDPOINTS, setShopId } from "@/services/endpoints";
import { fetchMyShops } from "@/services/api/shopHelpers";
import { parseJwtPayload } from "@/services/api/tokenManager";

// ─── Type Guards ─────────────────────────────────────────────────────────────

const isSubGroup = (item: SubItem): item is SubGroup =>
  (item as SubGroup).type === "group";

// ─── Design tokens (kept within the existing blue theme) ────────────────────
// Centralising the recurring class strings keeps every nav level visually
// consistent and makes future tweaks a one-line change instead of a find/replace.

const tokens = {
  itemBase:
    "group relative flex items-center w-full rounded-md text-[13px] font-medium leading-none outline-none cursor-pointer select-none transition-colors duration-150",
  itemActive: "bg-white/[0.12] text-white",
  itemInactive: "text-white/70 hover:bg-white/[0.06] hover:text-white/95",
  iconActive: "opacity-100",
  iconInactive: "opacity-60 group-hover:opacity-80",
  subItemActive: "bg-white/10 text-white",
  subItemInactive: "text-white/55 hover:bg-white/[0.05] hover:text-white/85",
  addBtn:
    "flex items-center justify-center rounded-[5px] bg-white/10 text-white/60 hover:bg-white border border-white/10 transition-all duration-150 active:scale-95 opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
};

// ─── Props ───────────────────────────────────────────────────────────────────

interface HoveredItemState {
  link: SidebarLink;
  top: number;
  right: number;
  height: number;
}

interface SidebarItemProps {
  link: SidebarLink;
  sidebarOpen: boolean;
  collapseTrigger: number;
  activeAccordion: string | null;
  setActiveAccordion: (name: string | null) => void;
  onHover: (item: HoveredItemState | null) => void;
  onNavigate: (path: string, askNewTab?: boolean) => void;
}

interface SubGroupItemProps {
  group: SubGroup;
  sidebarOpen: boolean;
  collapseTrigger: number;
}

// ─── Sidebar Root ─────────────────────────────────────────────────────────────

const SIDEBAR_STORAGE_KEY = "inventq_sidebar_open";

const Sidebar: FC<{ links: SidebarLink[] }> = ({ links }) => {
  const [isOpen, setIsOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return window.matchMedia("(min-width: 1024px)").matches;
  });

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(isOpen));
    } catch {
      // ignore storage errors
    }
  }, [isOpen]);

  // Desktop (>=1024px) is collapsible; Tablet (768px-1023px) stays in compact floating icon mode
  const effectiveOpen = isDesktop && isOpen;

  const [hoveredItem, setHoveredItem] = useState<HoveredItemState | null>(null);
  const hoverCloseTimer = useRef<number | null>(null);
  const sidebarRef = useRef<HTMLDivElement | null>(null);
  const [collapseTrigger, setCollapseTrigger] = useState(0);
  const [activeAccordion, setActiveAccordion] = useState<string | null>(null);
  const [promptData, setPromptData] = useState<{ path: string; open: boolean } | null>(null);
  const { settings } = usePurchaseSettings();


  // ── Shop selector state ──────────────────────────────────────────────────────
  const [shops, setShops] = useState<Array<{ id: string; name: string; logo_url?: string; categories?: string[]; visible_online?: boolean }>>([]);
  const [currentShopId, setCurrentShopId] = useState<string | null>(() => {
    const sid = localStorage.getItem("shop_id");
    return sid && sid !== "string" ? sid : null;
  });

  // ── User profile state ───────────────────────────────────────────────────────
  const [userInfo, setUserInfo] = useState<{ name: string; email: string; initial: string }>(() => {
    let email = localStorage.getItem("user_email") || "";
    let name = localStorage.getItem("user_name") || "";

    const token = localStorage.getItem("auth_token");
    if (token && token.split(".").length === 3) {
      try {
        const payload = parseJwtPayload(token);
        if (payload) {
          if (!email && payload.email) email = payload.email;
          if (!name && (payload.entity_name || payload.name || payload.user_name)) {
            name = payload.entity_name || payload.name || payload.user_name;
          }
        }
      } catch (e) {
        console.warn("Could not decode token for user info:", e);
      }
    }

    if (!name && email) {
      const usernamePart = email.split("@")[0];
      name = usernamePart
        .split(/[._-]/)
        .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
        .join(" ");
    }

    const displayName = name || "Admin User";
    const displayEmail = email || "admin@inventq.io";
    const initial = (displayName.charAt(0) || displayEmail.charAt(0) || "U").toUpperCase();

    return { name: displayName, email: displayEmail, initial };
  });

  // Fetch shops
  useEffect(() => {
    fetchMyShops()
      .then((rawList) => {
        const list = (rawList || []).filter((s: any) => !s.is_deleted);
        setShops(list);
        const shopId = localStorage.getItem("shop_id");
        const shop = (shopId && shopId !== "string" ? list.find((s: any) => s.id === shopId) : null) ?? list[0];
        if (shop) {
          setCurrentShopId(shop.id);
          if (!shopId || shopId === "string") {
            setShopId(shop.id);
            localStorage.setItem("shop_id", shop.id);
          }
        }
      })
      .catch(() => {});
  }, []);
  // ── End shop selector state ──────────────────────────────────────────────────

  const handleNavigation = useCallback((path: string, askNewTab?: boolean) => {
    if (askNewTab) {
      setPromptData({ path, open: true });
    }
  }, []);

  const confirmNavigation = (newTab: boolean) => {
    if (promptData) {
      if (newTab) {
        const cleanPath = `${promptData.path}?mode=clean`;
        window.open(cleanPath, "_blank", "noopener,noreferrer");
      } else {
        window.location.href = promptData.path;
      }
      setPromptData(null);
    }
  };

  const [allowedModules, setAllowedModules] = useState<string[] | null>(null);

  useEffect(() => {
    const shopId = localStorage.getItem("shop_id");
    const userId = localStorage.getItem("user_id");
    if (!shopId || !userId || shopId === "string") return;

    employeeApi.getEmployeesByShop(shopId)
      .then((empRes: any) => {
        const list = empRes?.data || empRes || [];
        if (Array.isArray(list) && list.length > 0) {
          const currentEmp = list.find((e: any) => 
            (userId && (e.user_id === userId || e.id === userId)) ||
            (userInfo.email && e.email?.toLowerCase() === userInfo.email.toLowerCase())
          ) || list[0];

          if (currentEmp) {
            const empName = currentEmp.name;
            const empEmail = currentEmp.email;
            if (empName || empEmail) {
              setUserInfo((prev) => {
                const resolvedName = empName || prev.name;
                const resolvedEmail = empEmail || prev.email;
                const initial = (resolvedName.charAt(0) || resolvedEmail.charAt(0) || "U").toUpperCase();
                if (empName) localStorage.setItem("user_name", empName);
                if (empEmail) localStorage.setItem("user_email", resolvedEmail);
                return { name: resolvedName, email: resolvedEmail, initial };
              });
            }
          }
        }
        // Call allowed modules API
        return apiClient.get(`${ENDPOINTS.EMPLOYEES}/modules/allowed`);
      })
      .then((res: any) => {
        if (res?.data && Array.isArray(res.data)) {
          setAllowedModules(res.data);
        }
      })
      .catch(() => {
        // Fallback: try fetching modules directly
        apiClient.get(`${ENDPOINTS.EMPLOYEES}/modules/allowed`)
          .then((res: any) => {
            if (res?.data && Array.isArray(res.data)) {
              setAllowedModules(res.data);
            }
          })
          .catch((err) => console.error("Failed to fetch allowed modules:", err));
      });
  }, []);

  const MODULE_MAP: Record<string, string> = {
    Dashboard: "DASHBOARD",
    Products: "PRODUCTS",
    Suppliers: "SUPPLIERS",
    Purchases: "PURCHASES",
    Inventory: "INVENTORY",
    Billing: "BILLING",
    Sales: "SALES",
    Customers: "CUSTOMERS",
    Employees: "EMPLOYEES",
    "Digital Store": "DIGITAL_STORE",
    "Online Orders": "ONLINE_ORDERS",
    Orders: "ONLINE_ORDERS",
  };

  const isCurrentShopConfigured = useMemo(() => {
    const active: any = shops.find((s: any) => s.id === currentShopId);
    if (!active) return false;
    if (active.visible_online === true) return true;
    if (active.can_show_digital_store_dashboard === true) return true;
    if (active.is_digital_store_configured === true) return true;
    const hasHours = Array.isArray(active.operating_hours) && active.operating_hours.length > 0;
    const hasDelivery = Array.isArray(active.delivery_options) && active.delivery_options.length > 0;
    return hasHours || hasDelivery;
  }, [shops, currentShopId]);

  const filteredLinks: SidebarLink[] = useMemo(() => {
    return links
      .filter((link) => {
        if (!allowedModules) return true; // Show default until loaded
        const moduleKey = MODULE_MAP[link.name];
        if (!moduleKey) return true;
        return allowedModules.includes(moduleKey);
      })
      .map((link) => {
        let updatedLink = { ...link };
        if (link.name === "Digital Store") {
          updatedLink.path = isCurrentShopConfigured ? "/profile" : "/setup-digital-store";
        }

        if (!updatedLink.subLinks) return updatedLink;

        const visibleSubItems = updatedLink.subLinks.filter((item) => {
          if (item.name === "Saved Drafts" || (!isSubGroup(item) && (item as SubLink).path?.includes('/drafts'))) {
            return false;
          }
          if (updatedLink.name === "Purchases" && isSubGroup(item) && item.settingsKey) {
            return settings[item.settingsKey] === true;
          }
          return true;
        });

        return { ...updatedLink, subLinks: visibleSubItems };
      });
  }, [links, settings, allowedModules, isCurrentShopConfigured]);

  const clearHoverTimer = useCallback(() => {
    if (hoverCloseTimer.current !== null) {
      window.clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = null;
    }
  }, []);

  const handleHover = useCallback(
    (item: HoveredItemState | null) => {
      clearHoverTimer();
      if (item) {
        const sidebarRight = sidebarRef.current?.getBoundingClientRect().right;
        setHoveredItem(sidebarRight ? { ...item, right: sidebarRight } : item);
      } else {
        hoverCloseTimer.current = window.setTimeout(() => {
          setHoveredItem(null);
        }, 90);
      }
    },
    [clearHoverTimer]
  );

  useEffect(() => {
    return () => clearHoverTimer();
  }, [clearHoverTimer]);

  useEffect(() => {
    if (effectiveOpen) {
      clearHoverTimer();
      setHoveredItem(null);
    }
  }, [effectiveOpen, clearHoverTimer]);

  const handleCollapseAll = useCallback(() => {
    setCollapseTrigger(prev => prev + 1);
    setActiveAccordion(null);
  }, []);

  return (
    <div
      ref={sidebarRef}
      style={{
        width: effectiveOpen ? 240 : 64,
        willChange: "width",
        background: `linear-gradient(to bottom, #286038 0%, #174B2E 50%, #0D3522 100%)`,
      }}
      className="relative flex flex-col h-full flex-shrink-0 rounded-2xl border border-white/15 shadow-[0_14px_34px_-10px_rgba(13,53,34,0.42),0_4px_12px_-2px_rgba(0,0,0,0.16)] transition-[width] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]"
    >
      {/* Brand Logo */}
      <div className={`relative flex-shrink-0 flex items-center ${effectiveOpen ? 'px-4 pt-4 pb-2' : 'justify-center pt-4 pb-2'}`}>
        <img 
          src={effectiveOpen ? "/logo/inventQ.png" : "/logo/logo.png"} 
          alt="inventQ" 
          className={effectiveOpen ? "h-[38px] w-auto object-contain drop-shadow-md" : "h-[32px] w-auto object-contain"}
        />
      </div>

      {/* ── Floating collapse toggle — right edge of sidebar (desktop only; tablet uses compact mode) ── */}
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={effectiveOpen ? "Collapse sidebar" : "Expand sidebar"}
        aria-expanded={effectiveOpen}
        className="hidden lg:flex absolute top-[66px] z-[100] w-6 h-6 rounded-full border shadow-md items-center justify-center text-white/80 hover:text-white hover:scale-105 active:scale-95 transition-all duration-200 cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/40"
        style={{ right: -12, backgroundColor: '#286038', borderColor: '#88B878', boxShadow: '0 4px 10px -1px rgba(0,0,0,0.28)' }}
      >
        <motion.div animate={{ rotate: effectiveOpen ? 0 : 180 }} transition={{ duration: 0.25 }}>
          <ChevronLeft size={12} strokeWidth={2.5} />
        </motion.div>
      </button>

      {/* Section label */}
      <AnimatePresence>
        {effectiveOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="px-3.5 pt-3 pb-1.5 flex items-center justify-between"
          >
            <span className="text-[10px] font-semibold tracking-[0.08em] uppercase text-white/35">
              Navigation
            </span>
            <button
              onClick={handleCollapseAll}
              aria-label="Collapse all sections"
              className="w-5 h-5 rounded flex items-center justify-center text-white/35 hover:bg-white/10 hover:text-white/75 focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/40 transition-colors duration-150 cursor-pointer"
              title="Collapse all"
            >
              <ListMinus size={12} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden flex flex-col gap-0.5 px-2.5 py-1.5 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
        {filteredLinks.map((link) => (
          <SidebarItem
            key={link.name}
            link={link}
            sidebarOpen={effectiveOpen}
            collapseTrigger={collapseTrigger}
            activeAccordion={activeAccordion}
            setActiveAccordion={setActiveAccordion}
            onHover={handleHover}
            onNavigate={handleNavigation}
          />
        ))}
      </nav>

      {/* New Tab Prompt Modal */}
      <AnimatePresence>
        {promptData?.open && (
          <div className="fixed inset-0 z-[10000] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPromptData(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 8 }}
              transition={{ duration: 0.15 }}
              className="relative w-full max-w-[340px] bg-white rounded-xl shadow-2xl overflow-hidden"
            >
              {/* Close Button */}
              <button
                onClick={() => setPromptData(null)}
                className="absolute top-3.5 right-3.5 w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-400 hover:text-slate-600 flex items-center justify-center transition-colors cursor-pointer z-10"
                aria-label="Close"
              >
                <X size={15} />
              </button>

              <div className="p-6">
                <div className="w-11 h-11 rounded-lg flex items-center justify-center mb-4" style={{ backgroundColor: '#F4F8F4' }}>
                  <Printer size={22} style={{ color: '#286038' }} />
                </div>
                <h3 className="text-[16px] font-semibold text-slate-800 mb-1.5">Open billing terminal</h3>
                <p className="text-[13px] text-slate-500 leading-relaxed mb-6">
                  Open the POS billing interface in a dedicated new tab for a distraction-free experience?
                </p>

                <div className="grid gap-2.5">
                  <button
                    onClick={() => confirmNavigation(true)}
                    className="w-full py-2.5 rounded-lg text-white text-[13.5px] font-semibold shadow-sm hover:opacity-90 active:scale-[0.98] transition-all duration-150 flex items-center justify-center gap-1.5"
                    style={{ backgroundColor: '#286038', boxShadow: '0 1px 2px rgba(40, 96, 56, 0.35)' }}
                  >
                    Open in new tab <ArrowRight size={15} />
                  </button>
                  <button
                    onClick={() => confirmNavigation(false)}
                    className="w-full py-2.5 rounded-lg bg-slate-50 text-slate-600 text-[13.5px] font-semibold hover:bg-slate-100 active:scale-[0.98] transition-all duration-150"
                  >
                    Keep in same page
                  </button>
                </div>
              </div>
              <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 flex items-center justify-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: '#286038' }} />
                <span className="text-[10px] font-bold text-slate-500 tracking-wide">inventQ Billing</span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating Hover Card / Tooltip (collapsed-state fixed overlay so it is never clipped) */}
      <AnimatePresence initial={false}>
        {hoveredItem && !effectiveOpen && (
          hoveredItem.link.subLinks && hoveredItem.link.subLinks.length > 0 ? (
            <motion.div
              key={`flyout-${hoveredItem.link.name}`}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -6 }}
              transition={{ duration: 0.12 }}
              style={{
                position: "fixed",
                top: Math.min(hoveredItem.top, Math.max(16, window.innerHeight - 280)),
                left: hoveredItem.right,
              }}
              onMouseEnter={clearHoverTimer}
              onMouseLeave={() => handleHover(null)}
              className="z-[9999] pl-3"
            >
              <div
                className="border border-white/15 rounded-xl shadow-2xl py-2 w-[212px] overflow-hidden"
                style={{ background: `linear-gradient(to bottom, #286038 0%, #174B2E 50%, #0D3522 100%)` }}
              >
                <div className="px-3.5 pb-2 mb-1 border-b border-white/10">
                  <span className="text-[10px] font-semibold text-white/60 uppercase tracking-wider">{hoveredItem.link.name}</span>
                </div>
                <div className="px-1.5 py-0.5 flex flex-col gap-0.5">
                  {hoveredItem.link.subLinks.map((item) => (
                    isSubGroup(item) ? (
                      item.children.map(child => <FlatSubLink key={child.path} sub={child} isPopup />)
                    ) : (
                      <FlatSubLink key={(item as SubLink).path} sub={item as SubLink} isPopup />
                    )
                  ))}
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={`tooltip-${hoveredItem.link.name}`}
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -4 }}
              transition={{ duration: 0.12 }}
              style={{
                position: "fixed",
                top: hoveredItem.top + hoveredItem.height / 2,
                left: hoveredItem.right + 12,
                transform: "translateY(-50%)",
              }}
              className="z-[9999] pointer-events-none flex items-center gap-2 bg-slate-900 text-white text-[11.5px] font-medium px-2.5 py-1.5 rounded-md whitespace-nowrap border border-white/10 shadow-lg tracking-tight"
            >
              <span>{hoveredItem.link.name}</span>
            </motion.div>
          )
        )}
      </AnimatePresence>

      {/* Divider */}
      <div className="h-px bg-white/10 mx-3" />

      {/* Footer */}
      <div className="p-2.5 flex flex-col gap-1">

        {/* User */}
        <div
          className={`flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-white/[0.06] transition-colors duration-150 cursor-default ${effectiveOpen ? "justify-start" : "justify-center"}`}
        >
          <div
            className="w-7 h-7 rounded-full bg-gradient-to-br from-[#C49850] to-[#D4A850] shrink-0 flex items-center justify-center text-[11px] font-semibold text-white ring-2 ring-white/10"
            title={`${userInfo.name} (${userInfo.email})`}
          >
            {userInfo.initial}
          </div>
          <AnimatePresence mode="wait">
            {effectiveOpen && (
              <motion.div
                key="user"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="min-w-0 flex-1"
              >
                <p className="text-[12px] font-medium text-white/85 leading-none mb-1 truncate" title={userInfo.name}>
                  {userInfo.name}
                </p>
                <p className="text-[10px] text-white/40 leading-none truncate" title={userInfo.email}>
                  {userInfo.email}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};

// ─── Top-level Sidebar Item ───────────────────────────────────────────────────

const SidebarItem = memo(({ link, sidebarOpen, collapseTrigger, activeAccordion, setActiveAccordion, onHover, onNavigate }: SidebarItemProps) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const Icon = link.icon;
  const hasSub = !!link.subLinks?.length;

  const isDescendantActive = (items: SubItem[]): boolean =>
    items.some((item) => {
      if (isSubGroup(item)) return item.children.some((c) => pathname === c.path);
      const pathToCheck = (item as SubLink).path;
      if (pathToCheck === "/sales/detail") {
        return pathname.startsWith("/sales/") && pathname !== "/sales";
      }
      if (pathToCheck === "/purchase/detail") {
        return pathname.startsWith("/purchase/detail/") && pathname !== "/purchase/detail";
      }
      return pathname === pathToCheck;
    });

  const isChildActive = hasSub && isDescendantActive(link.subLinks!);

  // Accordion: controlled by parent's activeAccordion state
  const isDrop = hasSub && activeAccordion === link.name;

  // Auto-open if a child is active
  useEffect(() => {
    if (isChildActive && hasSub) {
      setActiveAccordion(link.name);
    }
  }, [isChildActive, hasSub, link.name, setActiveAccordion]);

  // Collapse All Trigger
  useEffect(() => {
    if (collapseTrigger > 0) {
      // setActiveAccordion(null) is called from parent; nothing needed here
    }
  }, [collapseTrigger]);

  const handleToggle = useCallback(() => {
    if (!sidebarOpen) return;
    setActiveAccordion(isDrop ? null : link.name);
  }, [sidebarOpen, isDrop, link.name, setActiveAccordion]);

  const getActiveClass = (isActive: boolean) =>
    isActive ? tokens.itemActive : tokens.itemInactive;

  const handleMouseEnter = useCallback((e: React.MouseEvent) => {
    if (!sidebarOpen) {
      const rect = e.currentTarget.getBoundingClientRect();
      onHover({ link, top: rect.top, right: rect.right, height: rect.height });
    }
  }, [sidebarOpen, onHover, link]);

  const handleMouseLeave = useCallback(() => {
    if (!sidebarOpen) {
      onHover(null);
    }
  }, [sidebarOpen, onHover]);

  return (
    <div
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="flex flex-col relative"
    >
      {hasSub ? (
        /* ── Dropdown trigger ── */
        <div className="relative flex items-center w-full">
          <button
            onClick={handleToggle}
            className={`${tokens.itemBase} h-9 px-2.5 flex-1 ${getActiveClass(isChildActive)} ${sidebarOpen ? "justify-between" : "justify-center"}`}
          >
            {isChildActive && sidebarOpen && (
              <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[2.5px] h-4 bg-white/70 rounded-full" />
            )}
            <div className="flex items-center gap-2.5 min-w-0">
              <Icon size={15} strokeWidth={1.6} className={`shrink-0 ${isChildActive ? tokens.iconActive : tokens.iconInactive}`} />
              <AnimatePresence mode="wait">
                {sidebarOpen && (
                  <motion.span
                    key="label"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.08 }}
                    className="truncate"
                  >
                    {link.name}
                  </motion.span>
                )}
              </AnimatePresence>
            </div>

            {sidebarOpen && (
              <motion.div
                animate={{ rotate: isDrop ? 90 : 0 }}
                transition={{ duration: 0.15, ease: "easeInOut" }}
                className="text-white/35 flex shrink-0 ml-auto"
              >
                <ChevronRight size={13} strokeWidth={2} />
              </motion.div>
            )}
          </button>

          {link.addPath && sidebarOpen && (
            <AddButton
              className="absolute right-7"
              title={`Add ${link.name}`}
              onClick={() => {
                if (link.askNewTab) {
                  onNavigate(link.addPath!, true);
                } else {
                  navigate(link.addPath!);
                }
              }}
            />
          )}
        </div>
      ) : (
        /* ── Plain NavLink ── */
        <div className="group/sub relative flex items-center w-full">
          {link.askNewTab ? (
            <div
              onClick={() => onNavigate(link.path!, true)}
              className={`${tokens.itemBase} h-9 px-2.5 flex-1 ${getActiveClass(false)} ${sidebarOpen ? "justify-between" : "justify-center"}`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon size={15} strokeWidth={1.6} className={`shrink-0 ${tokens.iconInactive}`} />
                <AnimatePresence mode="wait">
                  {sidebarOpen && (
                    <motion.span
                      key="label"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.08 }}
                      className="truncate"
                    >
                      {link.name}
                    </motion.span>
                  )}
                </AnimatePresence>
              </div>
            </div>
          ) : (
            <NavLink
              to={link.path!}
              target={link.newTab ? "_blank" : undefined}
              rel={link.newTab ? "noopener noreferrer" : undefined}
              className={({ isActive }) => {
                const isActuallyActive = isActive || (link.name === "Digital Store" && (pathname === "/profile" || pathname === "/setup-digital-store"));
                return `${tokens.itemBase} h-9 px-2.5 flex-1 ${getActiveClass(isActuallyActive)} ${sidebarOpen ? "justify-between" : "justify-center"}`;
              }}
            >
              {({ isActive }) => {
                const isActuallyActive = isActive || (link.name === "Digital Store" && (pathname === "/profile" || pathname === "/setup-digital-store"));
                return (
                  <>
                    {isActuallyActive && sidebarOpen && (
                      <motion.div
                        layoutId="activeIndicator"
                        className="absolute left-0 top-1/2 -translate-y-1/2 w-[2.5px] h-4 bg-white/70 rounded-full"
                      />
                    )}
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        size={15}
                        strokeWidth={1.6}
                        className={`shrink-0 ${isActuallyActive ? tokens.iconActive : tokens.iconInactive}`}
                      />
                      <AnimatePresence mode="wait">
                        {sidebarOpen && (
                          <motion.span
                            key="label"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.08 }}
                            className="truncate flex-1 min-w-0"
                          >
                            {link.name}
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </div>
                  </>
                );
              }}
            </NavLink>
          )}
          {link.addPath && sidebarOpen && (
            <AddButton
              className="absolute right-2"
              title={`Add ${link.name}`}
              onClick={() => {
                if (link.askNewTab) {
                  onNavigate(link.addPath!, true);
                } else {
                  navigate(link.addPath!);
                }
              }}
            />
          )}
        </div>
      )}

      {/* ── Submenu panel ── */}
      <AnimatePresence initial={false}>
        {hasSub && isDrop && sidebarOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.4, 0, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-0.5 ml-[17px] pl-2.5 border-l border-white/10 py-0.5 flex flex-col gap-0.5">
              {link.subLinks!.map((item) =>
                isSubGroup(item) ? (
                  <SubGroupItem
                    key={item.name}
                    group={item}
                    sidebarOpen={sidebarOpen}
                    collapseTrigger={collapseTrigger}
                  />
                ) : (
                  <FlatSubLink key={(item as SubLink).path} sub={item as SubLink} />
                )
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

// ─── SubGroup (folder) Item — Level 2 ────────────────────────────────────────

const SubGroupItem: FC<SubGroupItemProps> = ({ group, collapseTrigger }) => {
  const { pathname } = useLocation();
  const isChildActive = group.children.some((c) => pathname === c.path);
  const [isOpen, setIsOpen] = useState(isChildActive);
  const Icon = group.icon;

  useEffect(() => {
    if (isChildActive) setIsOpen(true);
  }, [isChildActive]);

  useEffect(() => {
    if (collapseTrigger > 0) {
      setIsOpen(false);
    }
  }, [collapseTrigger]);

  return (
    <div className="flex flex-col">
      {/* Group header button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center justify-between px-2 py-1.5 rounded text-[11.5px] font-medium tracking-normal transition-colors duration-150 w-full text-left ${isChildActive
          ? "text-white/85"
          : "text-white/50 hover:text-white/75"
          }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {Icon && (
            <Icon
              size={12}
              strokeWidth={1.75}
              className={`shrink-0 ${isChildActive ? "opacity-80" : "opacity-40"}`}
            />
          )}
          <span className="truncate">{group.name}</span>
        </div>
        <motion.div
          animate={{ rotate: isOpen ? 90 : 0 }}
          transition={{ duration: 0.15, ease: "easeInOut" }}
          className={`shrink-0 ${isChildActive ? "text-white/45" : "text-white/25"}`}
        >
          <ChevronRight size={11} strokeWidth={2} />
        </motion.div>
      </button>

      {/* Level 3: children */}
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15, ease: [0.4, 0, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="ml-3 pl-2 py-0.5 flex flex-col gap-0.5">
              {group.children.map((child) => (
                <FlatSubLink key={child.path} sub={child} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// ─── Flat SubLink — reusable leaf node ───────────────────────────────────────

const FlatSubLink: FC<{ sub: SubLink; isPopup?: boolean }> = memo(({ sub, isPopup = false }) => {
  const Icon = sub.icon;
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const active = useMemo(() => {
    if (sub.path === "/sales/detail") {
      return pathname.startsWith("/sales/") && pathname !== "/sales";
    }
    if (sub.path === "/purchase/detail") {
      return pathname.startsWith("/purchase/detail/") && pathname !== "/purchase/detail";
    }
    return pathname === sub.path;
  }, [pathname, sub.path]);

  return (
    <div className="group/sub relative flex items-center w-full">
      <NavLink
        to={sub.path}
        className={({ isActive }) => {
          const isReallyActive = active || isActive;
          return `flex-1 flex items-center gap-1.5 py-1.5 pl-2.5 pr-1 text-[12px] font-medium rounded-[5px] no-underline tracking-normal leading-none transition-colors duration-150 ${isReallyActive
            ? (isPopup ? "bg-white/15 text-white font-semibold" : tokens.subItemActive)
            : (isPopup ? "text-white/60 hover:text-white hover:bg-white/[0.06]" : tokens.subItemInactive)
            }`;
        }}
      >
        {({ isActive }) => (
          <>
            {Icon && (
              <Icon
                size={12}
                strokeWidth={1.75}
                className={`shrink-0 ${isActive || active ? "opacity-90" : "opacity-40"}`}
              />
            )}
            <span className="truncate">{sub.name}</span>
          </>
        )}
      </NavLink>

      {sub.addPath && (
        <AddButton
          className={`absolute right-1.5 ${isPopup ? "bg-transparent border-transparent hover:bg-white/10" : ""} ${active ? "opacity-100" : ""}`}
          title={`Add ${sub.name.replace(/s\sInfos|Infos|List/g, '')}`}
          onClick={() => navigate(sub.addPath!)}
        />
      )}
    </div>
  );
});

// ─── Shared "+" action button ─────────────────────────────────────────────────

const AddButton: FC<{ onClick: () => void; title: string; className?: string }> = ({ onClick, title, className = "" }) => (
  <button
    onClick={(e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    }}
    title={title}
    aria-label={title}
    className={`w-5 h-5 shrink-0 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/40 ${tokens.addBtn} ${className}`}
  >
    <Plus size={11} strokeWidth={2.5} />
  </button>
);

export default Sidebar;
