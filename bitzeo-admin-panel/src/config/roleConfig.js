import {
  LayoutGrid,
  Shapes,
  UserPlus,
  UsersRound,
  MonitorPlay,
  Zap,
  LifeBuoy,
  Copyright,
  MessagesSquare,
  Trash2,
  Inbox,
  Shield,
  DollarSign,
  Headphones,
  Eye,
  Megaphone,
  Wallet,
} from "lucide-react";

/**
 * Role configuration for the admin panel.
 * Defines which nav items, dashboard routes, and features each role can access.
 */

// ─── NAV ITEMS ────────────────────────────────────────────────
const ALL_NAV_ITEMS = [
  { to: "/", icon: LayoutGrid, label: "Dashboard", roles: ["admin", "finance", "read-only"] },
  { to: "/create-employee", icon: UserPlus, label: "Employee Onboarding", roles: ["admin"] },
  { to: "/category", icon: Shapes, label: "Content Categories", roles: ["admin"] },
  { to: "/alluser", icon: UsersRound, label: "User Management", roles: ["admin", "finance", "support", "read-only"] },
  { to: "/video", icon: MonitorPlay, label: "Video Content", roles: ["admin", "support", "read-only"] },
  { to: "/shorts", icon: Zap, label: "Short-form Content", roles: ["admin", "support", "read-only"] },
  { to: "/ads", icon: Megaphone, label: "Ad Management", roles: ["admin", "finance", "read-only"] },
  { to: "/payments", icon: Wallet, label: "Payment Transactions", roles: ["admin", "finance", "read-only"] },
  { to: "/support-dashboard", icon: LifeBuoy, label: "Support Operations", roles: ["finance", "read-only"] },
  // Admin sees Support Management as 4 flat sidebar pages (Overview first)
  { to: "/support-dashboard", icon: LifeBuoy, label: "Support Dashboard", roles: ["admin"] },
  { to: "/copyright/cases", icon: Copyright, label: "Copyright Cases", roles: ["admin"] },
  { to: "/support/contact", icon: MessagesSquare, label: "Support Queries", roles: ["admin"] },
  { to: "/support/deletion", icon: Trash2, label: "Deletion Requests", roles: ["admin"] },
];

// ─── SUPPORT-ROLE NAV OVERRIDES ───────────────────────────────
// The support employee's sidebar shows only these items, in this
// order. The support-management areas are full sidebar pages instead
// of tabs inside the Support Dashboard.
const SUPPORT_NAV = [
  { to: "/support-dashboard", icon: LifeBuoy, label: "Support Dashboard" },
  { to: "/my-tickets", icon: Inbox, label: "Assigned Tickets" },
  { to: "/alluser", icon: UsersRound, label: "User Management" },
  { to: "/video", icon: MonitorPlay, label: "Video Content" },
  { to: "/shorts", icon: Zap, label: "Short-form Content" },
  { to: "/copyright/cases", icon: Copyright, label: "Copyright Cases" },
  { to: "/support/contact", icon: MessagesSquare, label: "Support Queries" },
  { to: "/support/deletion", icon: Trash2, label: "Deletion Requests" },
];

// ─── ROUTE OVERRIDES ──────────────────────────────────────────
// Maps URL path prefixes to allowed roles for routes whose URL
// does NOT share a prefix with any ALL_NAV_ITEMS entry.
// Checked before the nav-items prefix fallback in canAccessRoute.
const ROUTE_OVERRIDES = [
  // Deleted Users has no sidebar item, but remains directly accessible to admins.
  { prefix: "/deleted-users", roles: ["admin"] },
  // User sub-routes: sidebar nav path is /alluser, but detail/edit use /users/
  { prefix: "/users/", roles: ["admin", "finance", "support", "read-only"] },
  // Uploads: has no sidebar nav item but is a valid content viewing route
  { prefix: "/uploads", roles: ["admin", "finance", "support", "read-only"] },
  { prefix: "/ads", roles: ["admin", "finance", "read-only"] },
  { prefix: "/payments", roles: ["admin", "finance", "read-only"] },
  // Copyright + support tabs live inside Support Management (/support-dashboard)
  { prefix: "/copyright", roles: ["admin", "finance", "support", "read-only"] },
  { prefix: "/support/contact", roles: ["admin", "support"] },
  { prefix: "/support/deletion", roles: ["admin", "support"] },
  { prefix: "/my-tickets", roles: ["support"] },
];

// ─── DASHBOARD ROUTES ─────────────────────────────────────────
const DASHBOARD_ROUTES = {
  admin: "/",
  finance: "/finance-dashboard",
  support: "/support-dashboard",
  "read-only": "/read-only-dashboard",
};

// ─── ROLE METADATA ────────────────────────────────────────────
const ROLE_META = {
  admin: {
    label: "Admin",
    displayName: "Admin",
    color: "text-bp-blue",
    bg: "bg-bp-blue/15",
    borderColor: "border-bp-blue/30",
    icon: Shield,
    description: "Full access to all platform features",
  },
  finance: {
    label: "Finance",
    displayName: "Finance Admin",
    color: "text-bp-yellow",
    bg: "bg-bp-yellow/15",
    borderColor: "border-bp-yellow/30",
    icon: DollarSign,
    description: "Financial data and transaction management",
  },
  support: {
    label: "Support",
    displayName: "Support Admin",
    color: "text-bp-cyan",
    bg: "bg-bp-cyan/15",
    borderColor: "border-bp-cyan/30",
    icon: Headphones,
    description: "User assistance and content moderation",
  },
  "read-only": {
    label: "Read-Only",
    displayName: "Viewer",
    color: "text-bp-text-muted",
    bg: "bg-bp-text-muted/15",
    borderColor: "border-bp-text-muted/30",
    icon: Eye,
    description: "View-only access — no modifications",
  },
};

// ─── FEATURE FLAGS ────────────────────────────────────────────
// Controls which action buttons / capabilities are available per role.
const FEATURE_FLAGS = {
  admin: {
    canEditUsers: true,
    canDeleteUsers: true,
    canHardDeleteUsers: true,
    canSuspendUsers: true,
    canBanUsers: true,
    canCreateEmployee: true,
    canManageCategory: true,
    canUploadVideo: true,
    canModerateContent: true,
    // canManageOrders: true,
    // canManageProducts: true,
    canCreateCopyrightCase: true,
    canUpdateCopyrightStatus: true,
    canDeleteCopyright: true,
    canManageSettings: true,
    showActionButtons: true,
    showQuickActions: true,
  },
  finance: {
    canEditUsers: false,
    canDeleteUsers: false,
    canSuspendUsers: false,
    canBanUsers: false,
    canCreateEmployee: false,
    canManageCategory: false,
    canUploadVideo: false,
    canModerateContent: false,
    // canManageOrders: false,
    // canManageProducts: false,
    canCreateCopyrightCase: false,
    canUpdateCopyrightStatus: false,
    canDeleteCopyright: false,
    canManageSettings: false,
    showActionButtons: false,
    showQuickActions: false,
  },
  support: {
    canEditUsers: false,
    canDeleteUsers: false,
    canSuspendUsers: false,
    canBanUsers: false,
    canCreateEmployee: false,
    canManageCategory: false,
    canUploadVideo: false,
    canModerateContent: true,
        // canManageOrders: false,
        // canManageProducts: false,
    canCreateCopyrightCase: true,
    canUpdateCopyrightStatus: true,
    canDeleteCopyright: false,
    canManageSettings: false,
    showActionButtons: true,
    showQuickActions: true,
  },
  "read-only": {
    canEditUsers: false,
    canDeleteUsers: false,
    canSuspendUsers: false,
    canBanUsers: false,
    canCreateEmployee: false,
    canManageCategory: false,
    canUploadVideo: false,
    canModerateContent: false,
    // canManageOrders: false,
    // canManageProducts: false,
    canCreateCopyrightCase: false,
    canUpdateCopyrightStatus: false,
    canDeleteCopyright: false,
    canManageSettings: false,
    showActionButtons: false,
    showQuickActions: false,
  },
};

// ─── HELPER FUNCTIONS ─────────────────────────────────────────

/**
 * Get the current role from localStorage.
 */
export const getCurrentRole = () => {
  try {
    return localStorage.getItem("adminRole") || "admin";
  } catch {
    return "admin";
  }
};

/**
 * Get nav items filtered for the current role.
 */
export const getNavItems = () => {
  const role = getCurrentRole();
  if (role === "support") {
    return SUPPORT_NAV;
  }
  return ALL_NAV_ITEMS.filter((item) => item.roles.includes(role));
};

/**
 * Get the dashboard route for a given role.
 */
export const getDashboardRoute = (role) => {
  return DASHBOARD_ROUTES[role] || DASHBOARD_ROUTES.admin;
};

/**
 * Get role metadata (label, color, icon, etc.).
 */
export const getRoleMeta = (role) => {
  return ROLE_META[role] || ROLE_META.admin;
};

/**
 * Get feature flags for the current role.
 */
export const getFeatureFlags = () => {
  const role = getCurrentRole();
  return FEATURE_FLAGS[role] || FEATURE_FLAGS["read-only"];
};

/**
 * Check if the current role has a specific feature.
 */
export const hasFeature = (featureName) => {
  const flags = getFeatureFlags();
  return flags[featureName] === true;
};

/**
 * Check if the current role can access a given route path.
 */
export const canAccessRoute = (path) => {
  const role = getCurrentRole();

  // Check explicit route overrides first (for paths whose URL prefix
  // differs from the sidebar nav path, e.g. /users/ vs /alluser).
  const override = ROUTE_OVERRIDES.find((o) => path.startsWith(o.prefix));
  if (override) {
    return override.roles.includes(role);
  }

  // Fall back to nav-item prefix matching.
  const item = ALL_NAV_ITEMS.find((nav) => {
    if (nav.to === "/") return path === "/";
    return path.startsWith(nav.to);
  });
  return item ? item.roles.includes(role) : false;
};
