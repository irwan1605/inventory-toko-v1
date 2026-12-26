import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export default function PasswordField({ className = "", label = "kata sandi", ...props }) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className="relative">
      <input {...props} type={visible ? "text" : "password"} className={className}
        style={{ paddingRight: "2.8rem" }} />
      <button type="button" disabled={props.disabled} aria-pressed={visible}
        aria-label={(visible ? "Sembunyikan " : "Tampilkan ") + label}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-500 hover:text-indigo-700"
        onClick={() => setVisible(v => !v)}>
        <Icon size={19} aria-hidden="true" />
      </button>
    </div>
  );
}
