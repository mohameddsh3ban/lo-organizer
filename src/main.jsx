import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";

// Desktop shell has no window.storage (that's a Claude-artifact API).
// Shim it onto localStorage so edits persist between launches.
if (!window.storage) {
  window.storage = {
    async get(key) {
      const value = localStorage.getItem(key);
      return value == null ? null : { value };
    },
    async set(key, value) {
      localStorage.setItem(key, value);
    },
    async delete(key) {
      localStorage.removeItem(key);
    },
  };
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
