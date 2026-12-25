"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { X } from "@phosphor-icons/react";

export type ActionSheetItem = {
  key: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  href?: string;
  onClick?: () => void;
};

export function useIsMobileViewport(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    const update = () => setIsMobile(mq.matches);
    update();
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, [breakpoint]);

  return isMobile;
}

export function ActionMenu({
  open,
  onClose,
  title = "Tùy chọn",
  subtitle,
  items,
  desktopClassName = "post-more-menu",
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  items: ActionSheetItem[];
  desktopClassName?: string;
}) {
  const isMobile = useIsMobileViewport(768);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !isMobile || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open, isMobile]);

  if (!open) return null;

  if (isMobile && typeof document !== "undefined") {
    return createPortal(
      <div
        className="mas-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div className="mas-sheet">
          <div className="mas-handle-wrap" aria-hidden="true">
            <span className="mas-handle" />
          </div>
          <div className="mas-head">
            <div className="mas-head-text">
              <h3>{title}</h3>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <button
              type="button"
              className="mas-close-btn"
              aria-label="Đóng tùy chọn"
              onClick={onClose}
            >
              <X size={18} weight="bold" />
            </button>
          </div>
          <div className="mas-list" role="menu">
            {items.map((item) =>
              item.href ? (
                <Link
                  key={item.key}
                  href={item.href}
                  role="menuitem"
                  className={`mas-item ${item.danger ? "is-danger" : ""}`}
                  onClick={() => {
                    onClose();
                    item.onClick?.();
                  }}
                >
                  <span className="mas-item-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="mas-item-copy">
                    <strong>{item.label}</strong>
                    {item.hint && <small>{item.hint}</small>}
                  </span>
                </Link>
              ) : (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  className={`mas-item ${item.danger ? "is-danger" : ""}`}
                  onClick={() => {
                    onClose();
                    item.onClick?.();
                  }}
                >
                  <span className="mas-item-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="mas-item-copy">
                    <strong>{item.label}</strong>
                    {item.hint && <small>{item.hint}</small>}
                  </span>
                </button>
              ),
            )}
          </div>
          <div className="mas-footer">
            <button type="button" className="mas-cancel-btn" onClick={onClose}>
              Hủy
            </button>
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <div className={desktopClassName} role="menu">
      {items.map((item) =>
        item.href ? (
          <Link
            key={item.key}
            href={item.href}
            role="menuitem"
            className={item.danger ? "is-danger" : undefined}
            onClick={() => {
              onClose();
              item.onClick?.();
            }}
          >
            {item.icon}
            <span>{item.label}</span>
          </Link>
        ) : (
          <button
            key={item.key}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            className={item.danger ? "is-danger" : undefined}
            onClick={() => {
              onClose();
              item.onClick?.();
            }}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ),
      )}
    </div>
  );
}
