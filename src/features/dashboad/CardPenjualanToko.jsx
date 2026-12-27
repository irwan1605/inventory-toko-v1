import { Link } from "react-router-dom";
import { storeId } from "../../data/TokoLabels";
import React, { memo } from "react";

const rupiah = (value) =>
  Number(value || 0).toLocaleString("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  });

function CardPenjualanToko({dataToko=[]}) {
  return <div className="store-summary">
    <table aria-label="Penjualan per toko">
      <thead><tr><th>Toko</th><th>Hari ini</th><th>Bulan ini</th></tr></thead>
      <tbody>{dataToko.map(item=>(
        <tr key={item.toko}>
          <th scope="row"><Link to={"/toko/"+storeId(item.toko)}>{item.toko}</Link></th>
          <td>{rupiah(item.omzetHariIni)}<small>{item.transaksiHariIni} transaksi</small></td>
          <td>{rupiah(item.omzetBulanIni)}<small>{item.transaksiBulanIni} transaksi</small></td>
        </tr>
      ))}</tbody>
    </table>
  </div>;
}
export default memo(CardPenjualanToko);
