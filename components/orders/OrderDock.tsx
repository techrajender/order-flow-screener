"use client";

import { useEffect, useState } from "react";
import ChartOrderPanel from "@/components/ChartOrderPanel";
import OrdersPanel from "./OrdersPanel";
import "./OrdersPanel.css";

/** Ticket and Orders as two stacked panels in the same order column. */
export default function OrderDock({
  onClose,
  inline = false,
}: {
  onClose: () => void;
  inline?: boolean;
}) {
  const [ordersMaximized, setOrdersMaximized] = useState(false);
  const [ordersCollapsed, setOrdersCollapsed] = useState(false);

  useEffect(() => {
    if (!ordersMaximized) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOrdersMaximized(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ordersMaximized]);

  const collapsed = ordersCollapsed && !ordersMaximized;

  return (
    <div
      className={`order-dock ${inline ? "is-inline" : ""} ${ordersMaximized ? "is-orders-maximized" : ""} ${collapsed ? "is-orders-collapsed" : "is-orders-auto"}`}
    >
      {!ordersMaximized && <ChartOrderPanel onClose={onClose} />}
      <OrdersPanel
        maximized={ordersMaximized}
        collapsed={collapsed}
        onToggleCollapse={() => setOrdersCollapsed((open) => !open)}
        onToggleMaximize={() => {
          setOrdersMaximized((open) => !open);
          setOrdersCollapsed(false);
        }}
        onCloseWindow={onClose}
      />
    </div>
  );
}
