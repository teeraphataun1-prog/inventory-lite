import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Save, Upload, Download, Trash2, Edit2, Search, Package, AlertTriangle, RotateCcw } from "lucide-react";

// --- Helpers ---
const STORAGE_KEY = "inventory_lite_v1";

function uid() {
  return Math.random().toString(36).slice(2, 9);
}

function formatMoney(n) {
  if (Number.isNaN(Number(n))) return "-";
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "THB" }).format(Number(n));
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function parseCSV(text) {
  // Simple CSV parser: header required: name,sku,quantity,price,minStock
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (!lines.length) return [];
  const header = lines.shift().split(",").map(h => h.trim().toLowerCase());
  const idx = (k) => header.indexOf(k);
  return lines.map(l => {
    const cols = l.split(",");
    return {
      id: uid(),
      name: cols[idx("name")]?.trim() || "",
      sku: cols[idx("sku")]?.trim() || "",
      quantity: Number(cols[idx("quantity")] || 0),
      price: Number(cols[idx("price")] || 0),
      minStock: Number(cols[idx("minstock")] || 0),
    };
  }).filter(r => r.name || r.sku);
}

function toCSV(rows) {
  const header = ["name","sku","quantity","price","minStock"].join(",");
  const body = rows.map(r => [r.name, r.sku, r.quantity, r.price, r.minStock].join(",")).join("\n");
  return header + "\n" + body;
}

// --- Components ---
function Field({ label, children }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-gray-600">{label}</span>
      {children}
    </label>
  );
}

function Button({ className = "", children, ...props }) {
  return (
    <button
      className={
        "inline-flex items-center gap-2 rounded-2xl px-4 py-2 shadow-sm border border-gray-200 bg-white hover:shadow transition " +
        className
      }
      {...props}
    >
      {children}
    </button>
  );
}

function Pill({ children, tone = "gray" }) {
  const tones = {
    gray: "bg-gray-100 text-gray-700 border-gray-200",
    green: "bg-emerald-100 text-emerald-700 border-emerald-200",
    red: "bg-rose-100 text-rose-700 border-rose-200",
    amber: "bg-amber-100 text-amber-700 border-amber-200",
    blue: "bg-blue-100 text-blue-700 border-blue-200",
  };
  return (
    <span className={`text-xs px-2 py-1 rounded-full border ${tones[tone]}`}>{children}</span>
  );
}

const EmptyState = ({ onAddSample }) => (
  <div className="flex flex-col items-center justify-center py-16 text-center gap-4">
    <Package className="w-10 h-10 text-gray-400" />
    <div className="text-xl font-semibold">ยังไม่มีสินค้าในสต๊อก</div>
    <div className="text-gray-500">เริ่มจากเพิ่มสินค้าชิ้นแรก หรือลองโหลดข้อมูลตัวอย่าง</div>
    <div className="flex gap-2">
      <Button onClick={onAddSample}><Upload className="w-4 h-4"/>โหลดตัวอย่าง</Button>
    </div>
  </div>
);

function useLocalStorageState(key, initial) {
  const [state, setState] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(state)); } catch {}
  }, [key, state]);
  return [state, setState];
}

export default function InventoryLite() {
  const fileRef = useRef(null);
  const [rows, setRows] = useLocalStorageState(STORAGE_KEY, []);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState({ key: "name", dir: "asc" });
  const [draft, setDraft] = useState({ id: null, name: "", sku: "", quantity: 0, price: 0, minStock: 0 });
  const [editingId, setEditingId] = useState(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = rows.filter(r => !q || r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q));
    out.sort((a, b) => {
      const { key, dir } = sortBy;
      const av = a[key];
      const bv = b[key];
      if (typeof av === "number" && typeof bv === "number") return dir === "asc" ? av - bv : bv - av;
      return dir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });
    return out;
  }, [rows, query, sortBy]);

  const totalValue = useMemo(() => rows.reduce((s, r) => s + Number(r.quantity) * Number(r.price), 0), [rows]);
  const lowStockCount = useMemo(() => rows.filter(r => r.minStock && r.quantity <= r.minStock).length, [rows]);

  function resetDraft() {
    setDraft({ id: null, name: "", sku: "", quantity: 0, price: 0, minStock: 0 });
    setEditingId(null);
  }

  function addOrUpdate() {
    if (!draft.name && !draft.sku) return;
    if (editingId) {
      setRows(prev => prev.map(r => r.id === editingId ? { ...r, ...draft, id: editingId, quantity: Number(draft.quantity||0), price: Number(draft.price||0), minStock: Number(draft.minStock||0) } : r));
    } else {
      setRows(prev => [{ ...draft, id: uid(), quantity: Number(draft.quantity||0), price: Number(draft.price||0), minStock: Number(draft.minStock||0) }, ...prev]);
    }
    resetDraft();
  }

  function onEdit(r) {
    setEditingId(r.id);
    setDraft({ id: r.id, name: r.name, sku: r.sku, quantity: r.quantity, price: r.price, minStock: r.minStock });
  }

  function remove(id) {
    setRows(prev => prev.filter(r => r.id !== id));
  }

  function exportCSV() {
    downloadText(`inventory-${new Date().toISOString().slice(0,10)}.csv`, toCSV(rows));
  }

  function importCSV(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const parsed = parseCSV(text);
      if (parsed.length) setRows(prev => [...parsed, ...prev]);
    };
    reader.readAsText(file);
    e.target.value = ""; // reset
  }

  function addSamples() {
    const sample = [
      { id: uid(), name: "กล่องกระดาษ Size S", sku: "BX-S", quantity: 120, price: 4.5, minStock: 50 },
      { id: uid(), name: "ซองไปรษณีย์พลาสติก", sku: "POLY-XS", quantity: 300, price: 1.8, minStock: 100 },
      { id: uid(), name: "กระดาษ A4 80gsm", sku: "A4-80", quantity: 24, price: 95, minStock: 20 },
    ];
    setRows(prev => [...sample, ...prev]);
  }

  function clearAll() {
    if (confirm("ลบข้อมูลทั้งหมด?")) setRows([]);
  }

  const StatCard = ({ icon: Icon, label, value, tone = "blue" }) => (
    <div className="p-4 rounded-2xl bg-white border shadow-sm flex items-center gap-3">
      <div className="p-2 rounded-xl bg-gray-50 border"><Icon className="w-5 h-5"/></div>
      <div className="flex flex-col">
        <span className="text-sm text-gray-500">{label}</span>
        <span className="text-xl font-semibold">{value}</span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-6xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-start sm:items-center justify-between gap-4 flex-col sm:flex-row">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Inventory Lite</h1>
            <p className="text-gray-500">ระบบจัดการสต๊อกแบบง่าย บันทึกข้อมูลในเบราว์เซอร์ของคุณ (ไม่ต้องต่ออินเทอร์เน็ต)</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => fileRef.current?.click()}><Upload className="w-4 h-4"/>นำเข้า CSV</Button>
            <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={importCSV}/>
            <Button onClick={exportCSV}><Download className="w-4 h-4"/>ส่งออก CSV</Button>
            <Button onClick={addSamples}><Plus className="w-4 h-4"/>ตัวอย่าง</Button>
            <Button className="text-rose-600 hover:bg-rose-50" onClick={clearAll}><Trash2 className="w-4 h-4"/>ล้างทั้งหมด</Button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
          <StatCard icon={Package} label="จำนวนรายการ" value={rows.length} />
          <StatCard icon={Save} label="มูลค่ารวมสต๊อก" value={formatMoney(totalValue)} />
          <StatCard icon={AlertTriangle} label="สินค้าใกล้หมด" value={lowStockCount} />
        </div>

        {/* Add / Edit Form */}
        <div className="mt-6 p-4 bg-white border rounded-2xl shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="font-semibold">{editingId ? "แก้ไขสินค้า" : "เพิ่มสินค้าใหม่"}</div>
            {editingId && (
              <Button onClick={resetDraft}><RotateCcw className="w-4 h-4"/>ยกเลิกแก้ไข</Button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
            <Field label="ชื่อสินค้า">
              <input className="border rounded-xl px-3 py-2" value={draft.name} onChange={e=>setDraft(p=>({...p,name:e.target.value}))} placeholder="เช่น กล่อง Size S"/>
            </Field>
            <Field label="รหัส/SKU">
              <input className="border rounded-xl px-3 py-2" value={draft.sku} onChange={e=>setDraft(p=>({...p,sku:e.target.value}))} placeholder="เช่น BX-S"/>
            </Field>
            <Field label="จำนวน">
              <input type="number" className="border rounded-xl px-3 py-2" value={draft.quantity} onChange={e=>setDraft(p=>({...p,quantity:Number(e.target.value)}))}/>
            </Field>
            <Field label="ราคา/หน่วย (บาท)">
              <input type="number" step="0.01" className="border rounded-xl px-3 py-2" value={draft.price} onChange={e=>setDraft(p=>({...p,price:Number(e.target.value)}))}/>
            </Field>
            <Field label="จุดเตือนขั้นต่ำ">
              <input type="number" className="border rounded-xl px-3 py-2" value={draft.minStock} onChange={e=>setDraft(p=>({...p,minStock:Number(e.target.value)}))}/>
            </Field>
            <div className="flex items-end">
              <Button className="bg-black text-white border-black hover:brightness-95 w-full" onClick={addOrUpdate}>
                {editingId ? <><Save className="w-4 h-4"/>บันทึก</> : <><Plus className="w-4 h-4"/>เพิ่มสินค้า</>}
              </Button>
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="mt-6 flex items-center justify-between gap-3 flex-col sm:flex-row">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:flex-none">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
              <input
                className="w-full sm:w-80 border rounded-2xl pl-9 pr-3 py-2 bg-white"
                placeholder="ค้นหาชื่อสินค้า หรือ SKU"
                value={query}
                onChange={(e)=>setQuery(e.target.value)}
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">เรียงตาม:</span>
            {[
              { key: "name", label: "ชื่อ" },
              { key: "sku", label: "SKU" },
              { key: "quantity", label: "จำนวน" },
              { key: "price", label: "ราคา" },
            ].map(opt => (
              <Button
                key={opt.key}
                className={`px-3 py-1 text-sm ${sortBy.key===opt.key?"bg-gray-900 text-white border-gray-900":"")}`}
                onClick={()=> setSortBy(s=>({ key: opt.key, dir: s.key===opt.key && s.dir==="asc"?"desc":"asc" }))}
              >
                {opt.label}{sortBy.key===opt.key ? (sortBy.dir==="asc"?" ↑":" ↓") : ""}
              </Button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="mt-3 bg-white border rounded-2xl overflow-hidden shadow-sm">
          <div className="grid grid-cols-12 gap-0 px-4 py-3 bg-gray-50 text-sm font-medium text-gray-600">
            <div className="col-span-4">สินค้า</div>
            <div className="col-span-2">SKU</div>
            <div className="col-span-2 text-right">จำนวน</div>
            <div className="col-span-2 text-right">ราคา/หน่วย</div>
            <div className="col-span-2 text-right">การจัดการ</div>
          </div>

          <AnimatePresence initial={false}>
            {filtered.length === 0 ? (
              <div className="p-4">
                <EmptyState onAddSample={addSamples} />
              </div>
            ) : (
              filtered.map((r) => {
                const low = r.minStock && r.quantity <= r.minStock;
                return (
                  <motion.div
                    key={r.id}
                    layout
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className={`grid grid-cols-12 gap-0 px-4 py-3 border-t text-sm items-center ${low?"bg-amber-50":""}`}
                  >
                    <div className="col-span-4 flex items-center gap-2">
                      <span className="font-medium">{r.name || <span className="text-gray-400">(ไม่มีชื่อ)</span>}</span>
                      {low ? <Pill tone="amber">ใกล้หมด ≤ {r.minStock}</Pill> : null}
                    </div>
                    <div className="col-span-2 text-gray-600">{r.sku}</div>
                    <div className="col-span-2 text-right">{r.quantity}</div>
                    <div className="col-span-2 text-right">{formatMoney(r.price)}</div>
                    <div className="col-span-2 flex items-center justify-end gap-2">
                      <Button className="px-3 py-1" onClick={()=>onEdit(r)}><Edit2 className="w-4 h-4"/>แก้ไข</Button>
                      <Button className="px-3 py-1 text-rose-600 hover:bg-rose-50" onClick={()=>remove(r.id)}><Trash2 className="w-4 h-4"/>ลบ</Button>
                    </div>
                  </motion.div>
                );
              })
            )}
          </AnimatePresence>
        </div>

        {/* Footer Summary */}
        <div className="mt-4 flex items-center justify-between text-sm text-gray-600">
          <div className="flex items-center gap-2">
            <span>รวม {rows.length} รายการ</span>
            <span>•</span>
            <span>มูลค่าสต๊อกรวม: <span className="font-semibold text-gray-900">{formatMoney(totalValue)}</span></span>
          </div>
          <div>
            <Pill tone="gray">ข้อมูลถูกเก็บในเครื่องของคุณ</Pill>
          </div>
        </div>

        {/* Tips */}
        <div className="mt-8 text-xs text-gray-500">
          <div className="font-medium text-gray-700 mb-1">เคล็ดลับ</div>
          <ul className="list-disc ml-5 space-y-1">
            <li>คลิก "ตัวอย่าง" เพื่อใส่ข้อมูลตัวอย่าง 2-3 รายการ</li>
            <li>ไฟล์ CSV สำหรับนำเข้า ต้องมีหัวคอลัมน์: <code>name, sku, quantity, price, minStock</code></li>
            <li>คุณสามารถส่งออก CSV แล้วเปิดแก้ไขใน Excel/Google Sheets ได้</li>
            <li>ถ้าต้องการใช้งานหลายเครื่อง แนะนำให้นำเข้าหรือส่งออกไฟล์เป็นระยะ</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
