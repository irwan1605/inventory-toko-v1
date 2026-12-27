import React, { useState } from "react";

import { FaFileExcel } from "react-icons/fa";

import { processImportMasterMotor } from "./processImportMasterMotor";

export default function ImportMasterBarangExcel({
  onImported,

  kategori = "",
}) {
  const [loading, setLoading] = useState(false);

  const handleImport = async (e) => {
    const file = e.target.files?.[0];

    if (!file || loading) return;

    setLoading(true);

    try {
      const result = await processImportMasterMotor({ file, kategori });
      onImported?.();
      alert(result.message);
    } catch (err) {
      alert(err.message || "Gagal mengimpor Excel.");
    } finally {
      setLoading(false);
      e.target.value = "";
    }
  };

  return (
    <label
      className="
          px-4 py-2
          rounded-lg
          bg-blue-600
          hover:bg-blue-700
          text-white
          text-sm
          font-semibold
          shadow
          cursor-pointer
          flex items-center gap-2
        "
    >
      <FaFileExcel />

      {loading ? "IMPORTING..." : `Import Excel ${kategori}`}

      <input type="file" hidden disabled={loading} accept=".xlsx,.xls" onChange={handleImport} />
    </label>
  );
}
