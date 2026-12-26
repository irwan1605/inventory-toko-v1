// ProtectedRoute.jsx
import React from "react";
import { Navigate } from "react-router-dom";

export default function ProtectedRoute({ allowedRoles = [], children }) {
  const raw = localStorage.getItem("user");
  const user = raw ? JSON.parse(raw) : null;

  if (!user) return <Navigate to="/" replace />;

  const role = user.role || "";

  const ok =
    allowedRoles.includes(role) ||
    allowedRoles.some(group => ["pic_toko", "spv_toko"].includes(group) &&
      role.startsWith(group) && /^\d+$/.test(role.slice(group.length)));

  return ok ? children : <Navigate to="/dashboard" replace />;
}
