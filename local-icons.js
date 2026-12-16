(function () {
  const paths = {
    "badge-dollar-sign": ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z", "M15 8.5c-.7-.4-1.7-.7-3-.7-1.8 0-3 .8-3 2.1 0 1.1.9 1.7 3 2.1 2.1.4 3 1 3 2.2 0 1.3-1.2 2.1-3 2.1-1.2 0-2.3-.3-3.2-.9", "M12 6.5v11"],
    "banknote": ["M3 7h18v10H3z", "M7 12h.01", "M17 12h.01", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"],
    "bar-chart-3": ["M4 20V10", "M12 20V4", "M20 20v-7"],
    "archive": ["M3 4h18v4H3z", "M5 8v12h14V8", "M10 12h4"],
    "archive-restore": ["M3 4h18v4H3z", "M5 8v12h14V8", "M12 16V11", "M9 14l3-3 3 3"],
    "circle-dollar-sign": ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z", "M15 9c-.6-.5-1.6-.8-3-.8-1.7 0-2.8.7-2.8 1.9 0 1 .8 1.6 2.8 1.9 2 .3 2.8.9 2.8 2 0 1.2-1.1 1.9-2.8 1.9-1.2 0-2.3-.3-3-.9", "M12 6.5v11"],
    "clipboard-list": ["M9 4h6l1 2h2v15H6V6h2l1-2Z", "M9 11h.01", "M12 11h3", "M9 15h.01", "M12 15h3"],
    "coins": ["M7 7c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3Z", "M7 7v4c0 1.7 3.1 3 7 3s7-1.3 7-3V7", "M3 12v4c0 1.7 3.1 3 7 3 1.7 0 3.3-.3 4.5-.8", "M3 12c0-1 1.2-1.9 3-2.4"],
    "download": ["M12 3v12", "M7 10l5 5 5-5", "M5 21h14"],
    "database-backup": ["M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z", "M4 6v6c0 1.4 2.4 2.6 5.8 2.9", "M20 6v5", "M15 17h6", "M18 14v6"],
    "file-down": ["M14 3H6v18h12V7l-4-4Z", "M14 3v4h4", "M12 11v6", "M9 14l3 3 3-3"],
    "file-spreadsheet": ["M14 3H6v18h12V7l-4-4Z", "M14 3v4h4", "M8 11h8", "M8 15h8", "M11 11v8"],
    "hand-coins": ["M3 14h4l3 3h5c1.2 0 2-.8 2-2", "M7 14l3-3h4c1 0 2 .8 2 2 0 .6-.2 1-.6 1.4", "M18 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z", "M3 19h12"],
    "key-round": ["M7 14a5 5 0 1 1 3.5-8.5A5 5 0 0 1 12 9l8 8-2 2-2-2-2 2-2-2-2 2-3-3Z", "M7 11h.01"],
    "layout-dashboard": ["M3 3h8v8H3z", "M13 3h8v5h-8z", "M13 10h8v11h-8z", "M3 13h8v8H3z"],
    "list-filter": ["M4 6h16", "M7 12h10", "M10 18h4"],
    "list-ordered": ["M10 6h10", "M10 12h10", "M10 18h10", "M4 6h1v4", "M4 10h2", "M4 14h2l-2 4h2"],
    "lock-keyhole": ["M6 10V8a6 6 0 1 1 12 0v2", "M5 10h14v11H5z", "M12 15v2"],
    "log-out": ["M14 8V5H5v14h9v-3", "M10 12h11", "M17 8l4 4-4 4"],
    "pencil": ["M4 20l4-1 11-11-3-3L5 16l-1 4Z", "M14 6l3 3"],
    "receipt": ["M5 3l2 1 2-1 2 1 2-1 2 1 2-1 2 1v18l-2-1-2 1-2-1-2 1-2-1-2 1-2-1V3Z", "M8 8h8", "M8 12h8", "M8 16h5"],
    "repeat-2": ["M17 2l4 4-4 4", "M3 11V9a3 3 0 0 1 3-3h15", "M7 22l-4-4 4-4", "M21 13v2a3 3 0 0 1-3 3H3"],
    "save": ["M5 3h12l2 2v16H5z", "M8 3v6h8", "M8 21v-7h8v7"],
    "search": ["M11 19a8 8 0 1 1 5.7-2.3L21 21", "M16.7 16.7 21 21"],
    "shield-alert": ["M12 3l8 4v5c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10V7l8-4Z", "M12 8v5", "M12 17h.01"],
    "trash-2": ["M3 6h18", "M8 6V4h8v2", "M6 6l1 15h10l1-15", "M10 11v6", "M14 11v6"],
    "upload": ["M12 21V9", "M7 14l5-5 5 5", "M5 3h14"],
    "user-plus": ["M15 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M19 8v6", "M16 11h6"],
    "users": ["M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M22 21v-2a4 4 0 0 0-3-3.9", "M16 3.1a4 4 0 0 1 0 7.8"],
    "wallet-cards": ["M4 7h16v13H4z", "M4 7l3-4h10l3 4", "M16 14h4", "M7 11h6"],
    "x": ["M6 6l12 12", "M18 6 6 18"]
  };

  function createIcon(name, source) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("width", "1em");
    svg.setAttribute("height", "1em");
    svg.setAttribute("aria-hidden", "true");
    const className = source.getAttribute("class");
    if (className) svg.setAttribute("class", className);
    svg.dataset.lucide = name;
    for (const d of paths[name] || paths["layout-dashboard"]) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    }
    return svg;
  }

  window.lucide = {
    createIcons() {
      document.querySelectorAll("i[data-lucide]").forEach((icon) => {
        icon.replaceWith(createIcon(icon.dataset.lucide, icon));
      });
    }
  };
})();
