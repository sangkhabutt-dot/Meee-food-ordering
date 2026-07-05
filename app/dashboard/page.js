import { getPurchaseSummaryRows } from "@/app/lib/orders-storage";
import { supabase } from "@/app/lib/supabaseClient";

// server component อ่านอย่างเดียว -> ดึงข้อมูลแล้ว "สรุปด้วย JavaScript"
// (จงใจไม่ใช้ SQL GROUP BY/View เพื่อให้เห็นว่า reduce ใน JS ก็สรุปได้)
// *หน้านี้คือ "เฉลย" ของโจทย์ prompt แดชบอร์ดในภาคบ่าย*
export const dynamic = "force-dynamic"; // ให้ตัวเลขสดเสมอ

export default async function DashboardPage() {
  if (!supabase)
    return <p className="warn">ยังไม่ได้เชื่อม Supabase — ตั้งค่า .env.local ก่อน</p>;

  const purchases = await getPurchaseSummaryRows();

  // ---- สรุปภาพรวม ----
  const totalOrders = purchases.length;
  const totalRevenue = purchases.reduce((s, r) => s + Number(r.total), 0);

  // ---- ยอดขายแยกตามเดือน ----
  const monthNames = [
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
  ];
  const chartColors = [
    "#38BDF8", "#0EA5E9", "#7DD3FC", "#22C55E", "#FBBF24", "#FB7185",
    "#A855F7", "#F97316", "#10B981", "#3B82F6", "#F43F5E", "#F59E0B",
  ];
  const monthlyTotals = purchases.reduce((acc, r) => {
    const date = new Date(r.created_at);
    if (Number.isNaN(date.getTime())) return acc;
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    if (!acc[key]) acc[key] = { year: date.getFullYear(), month: date.getMonth(), revenue: 0 };
    acc[key].revenue += Number(r.total);
    return acc;
  }, {});
  const monthlySales = Object.entries(monthlyTotals)
    .map(([key, value]) => ({
      key,
      label: `${monthNames[value.month]} ${value.year}`,
      revenue: value.revenue,
    }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((item, index) => ({
      ...item,
      color: chartColors[index % chartColors.length],
    }));
  const maxRevenue = monthlySales.reduce((max, row) => Math.max(max, row.revenue), 0);

  // ---- จัดกลุ่ม "เมนูขายดี" (รวมจำนวนจาน + ยอดต่อเมนู) ----
  const byMenu = {};
  for (const r of purchases) {
    if (!byMenu[r.product_name]) byMenu[r.product_name] = { dishes: 0, revenue: 0 };
    byMenu[r.product_name].dishes += Number(r.quantity);
    byMenu[r.product_name].revenue += Number(r.total);
  }
  const bestSellers = Object.entries(byMenu)
    .map(([name, v]) => ({ name, ...v }))
    .sort((a, b) => b.dishes - a.dishes);
  const bestSellerChart = bestSellers.slice(0, 6);
  const maxBestSellerDishes = bestSellerChart.reduce((max, item) => Math.max(max, item.dishes), 0);

  // ---- จัดกลุ่ม "โต๊ะที่คึกคัก" (ยอดต่อโต๊ะ) ----
  const byTable = {};
  for (const r of purchases) {
    const key = r.table_number;
    if (!byTable[key]) byTable[key] = { orders: 0, revenue: 0 };
    byTable[key].orders += 1;
    byTable[key].revenue += Number(r.total);
  }
  const busyTables = Object.entries(byTable)
    .map(([table, v]) => ({ table: Number(table), ...v }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5); // เอา 5 อันดับแรก

  return (
    <div>
      <h2 className="page-title">แดชบอร์ด</h2>

      {/* การ์ดสรุป */}
      <div className="stat-grid">
        <StatCard label="ยอดขายรวม" value={`${totalRevenue.toLocaleString()} ฿`} />
        <StatCard label="จำนวนรายการสั่ง" value={totalOrders.toLocaleString()} />
      </div>

      {/* เมนูขายดี */}
      <div className="panel">
        <h3 className="section-title">เมนูขายดี</h3>
        <table className="data-table">
          <thead>
            <tr>
              <th>อันดับ</th>
              <th>เมนู</th>
              <th className="td-center">จำนวนจาน</th>
              <th className="td-right">ยอดขาย</th>
            </tr>
          </thead>
          <tbody>
            {bestSellers.map((m, i) => (
              <tr key={m.name}>
                <td>{i + 1}</td>
                <td>{m.name}</td>
                <td className="td-center">{m.dishes}</td>
                <td className="td-right">{m.revenue.toLocaleString()} ฿</td>
              </tr>
            ))}
            {bestSellers.length === 0 && (
              <tr><td colSpan={4} className="empty-row">ยังไม่มีข้อมูล</td></tr>
            )}
          </tbody>
        </table>

        <div className="chart-grid">
          <div className="chart-block">
            <h4 className="chart-title">ยอดขายเปรียบเทียบรายเดือน</h4>
            {monthlySales.length > 0 ? (
              <div className="bar-chart">
                {monthlySales.map((item) => (
                  <div key={item.key} className="bar-item">
                    <div className="bar-value">{item.revenue.toLocaleString()} ฿</div>
                    <div className="bar-column" title={`${item.label} : ${item.revenue.toLocaleString()} ฿`}>
                      <div
                        className="bar-fill"
                        style={{
                          height: `${maxRevenue ? Math.max((item.revenue / maxRevenue) * 100, 8) : 8}%`,
                          background: item.color,
                          boxShadow: `0 0 18px rgba(${parseInt(item.color.slice(1, 3), 16)}, ${parseInt(item.color.slice(3, 5), 16)}, ${parseInt(item.color.slice(5, 7), 16)}, 0.15)`,
                        }}
                      />
                    </div>
                    <div className="bar-label">{item.label}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">ยังไม่มีข้อมูลยอดขายรายเดือน</p>
            )}
          </div>

          <div className="chart-block">
            <h4 className="chart-title">กราฟเมนูขายดี</h4>
            {bestSellerChart.length > 0 ? (
              <div className="bar-chart">
                {bestSellerChart.map((item) => (
                  <div key={item.name} className="bar-item">
                    <div className="bar-value">{item.dishes} จาน</div>
                    <div className="bar-column" title={`${item.name} : ${item.dishes} จาน`}>
                      <div
                        className="bar-fill best-seller"
                        style={{ height: `${maxBestSellerDishes ? Math.max((item.dishes / maxBestSellerDishes) * 100, 8) : 8}%` }}
                      />
                    </div>
                    <div className="bar-label">{item.name}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">ยังไม่มีข้อมูลเมนูขายดี</p>
            )}
          </div>
        </div>
      </div>

      {/* โต๊ะที่คึกคัก — มิติใหม่จากคอลัมน์ table_number */}
      {/* <div className="panel">
        <h3 className="section-title">โต๊ะที่คึกคัก (5 อันดับตามยอดขาย)</h3>
        <table className="data-table">
          <thead>
            <tr>
              <th>โต๊ะ</th>
              <th className="td-center">จำนวนรายการ</th>
              <th className="td-right">ยอดขาย</th>
            </tr>
          </thead>
          <tbody>
            {busyTables.map((t) => (
              <tr key={t.table}>
                <td>โต๊ะ {t.table}</td>
                <td className="td-center">{t.orders}</td>
                <td className="td-right">{t.revenue.toLocaleString()} ฿</td>
              </tr>
            ))}
            {busyTables.length === 0 && (
              <tr><td colSpan={3} className="empty-row">ยังไม่มีข้อมูล</td></tr>
            )}
          </tbody>
        </table>
      </div> */}
    </div>
  );
}

// การ์ดตัวเลขสรุปแบบง่าย
function StatCard({ label, value }) {
  return (
    <div className="stat-card">
      <p className="stat-label">{label}</p>
      <p className="stat-value">{value}</p>
    </div>
  );
}
