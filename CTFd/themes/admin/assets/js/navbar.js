import $ from "jquery";

const MIN_WIDTH = 180;
const MAX_WIDTH = 480;

function save(key, value) {
  try {
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  } catch (_e) {
    // localStorage can be unavailable
  }
}

function bindLayoutToggle(root) {
  const toggle = document.getElementById("admin-nav-layout-toggle");
  if (!toggle) {
    return;
  }

  const label = () => {
    const text = root.classList.contains("admin-sidebar")
      ? "Move navigation to top"
      : "Move navigation to sidebar";
    toggle.setAttribute("title", text);
    toggle.setAttribute("data-original-title", text);
    toggle.setAttribute("aria-label", text);
  };
  label();

  toggle.addEventListener("click", (e) => {
    e.preventDefault();
    const sidebar = root.classList.toggle("admin-sidebar");
    save("admin-nav-layout", sidebar ? "side" : "top");
    $(toggle).tooltip("hide");
    label();
  });
}

function bindResizer(root) {
  const resizer = document.getElementById("admin-nav-resizer");
  if (!resizer) {
    return;
  }

  let dragging = false;
  let lastWidth = null;

  const setWidth = (px) => {
    const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(px)));
    root.style.setProperty("--admin-sidebar-width", `${width}px`);
    return width;
  };

  const stop = (e) => {
    if (!dragging) {
      return;
    }
    dragging = false;
    resizer.releasePointerCapture(e.pointerId);
    resizer.classList.remove("active");
    root.classList.remove("admin-nav-resizing");
    if (lastWidth !== null) {
      save("admin-nav-width", lastWidth);
    }
    lastWidth = null;
  };

  resizer.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    dragging = true;
    resizer.setPointerCapture(e.pointerId);
    resizer.classList.add("active");
    root.classList.add("admin-nav-resizing");
  });

  resizer.addEventListener("pointermove", (e) => {
    if (dragging) {
      lastWidth = setWidth(e.clientX);
    }
  });

  resizer.addEventListener("pointerup", stop);
  resizer.addEventListener("pointercancel", stop);

  resizer.addEventListener("dblclick", () => {
    root.style.removeProperty("--admin-sidebar-width");
    save("admin-nav-width", null);
  });
}

export default function navbar() {
  const root = document.documentElement;
  bindLayoutToggle(root);
  bindResizer(root);
}
