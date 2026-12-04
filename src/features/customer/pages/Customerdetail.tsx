import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Mail, Pencil, User, Phone, Trash2,
  CreditCard, Database, MapPin, Tag, FileText,
  Layers, Check, X as XIcon, Calendar, Clock
} from "lucide-react";
import {
  fmt, SectionCard, FormInput, FormTextarea
} from "./CustomerDetailComponents";
import { Modal, ProfileHeaderCard } from "@/components/common/SuperUI";
import { SearchBar } from "@/components/ui";
import { BiLogoWhatsapp } from "react-icons/bi";
import { useApi } from "@/context/ApiContext";
import { useBusinessApi } from "@/context/BusinessApiContext";
import { useToast } from "@/context/ToastContext";
import { useHeader } from "@/context/HeaderContext";
import { ENDPOINTS, SHOP_ID } from "@/services/endpoints";
import SkeletonLoader from "@/components/common/SkeletonLoader";
import Loader from "@/components/common/Loader";
import type { CustomerRecord } from "@/types/api";
import { SearchSelect } from "@/components/inputbuilders/SearchSelect";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { CustomerPurchasesTable } from "@/components/common/HistoryTables";
import { RecordPaymentModal } from "@/features/customer/components/RecordPaymentModal";
import { customerCustomFieldsApi } from "@/services/api/customer";
import type { CustomerCustomFieldDefinition, CustomerCustomFieldValue } from "../type";

const isBoolTrue = (val: any): boolean => {
  if (val === true || val === 1) return true;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes';
  }
  return false;
};

const isBoolFalse = (val: any): boolean => {
  if (val === false || val === 0) return true;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    return s === 'false' || s === '0' || s === 'no';
  }
  return false;
};

// ── Search bar ──────────────────────────────────────────────────────────────
const CustomerSearch = () => {
  const navigate = useNavigate();
  const { customer: customerApi } = useBusinessApi();

  const fetchCustomers = async (q: string) => {

    try {
      const res = await customerApi.getCustomersByShopId(localStorage.getItem('shop_id') || SHOP_ID, { limit: '8', offset: '1', q });
      let actualData = res?.data;
      if (actualData && typeof actualData === 'object' && !Array.isArray(actualData) && 'datas' in actualData) {
        actualData = actualData.datas;
      }
      const data = actualData ? (Array.isArray(actualData) ? actualData : [actualData]) : [];
      return data.map((c: any) => ({
        ...c,
        displayName: String(c.name || c.datas?.name || c.datas?.full_name || c.datas?.customer_name || c.id)
      }));
    } catch (_error) {
      return [];
    }
  };

  return (
    <div className="w-full relative z-50">
      <SearchSelect
        labelKey="displayName"
        valueKey="id"
        fetchOptions={fetchCustomers}
        placeholder="Search customer by name / ID…"
        className="w-full"
        onChange={(val) => {
          if (val) {
            navigate(`/customers/${val}`);
          }
        }}
      />
    </div>
  );
};

// ── Static payment / activity data (frontend-only feature) ──────────────────




// ─── Helper Components ────────────────────────────────────────────────────────
const DetailItem = ({ icon: Icon, label, value, onClick }: { icon: any, label: string, value: string, onClick?: () => void }) => (
  <div
    onClick={onClick}
    className={`flex items-start gap-3 p-1 -m-1 rounded-lg transition-colors ${onClick ? "cursor-pointer hover:bg-slate-50 active:scale-[0.98]" : ""}`}
  >
    <div className="w-7 h-7 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
      <Icon size={12} strokeWidth={2.5} />
    </div>
    <div className="min-w-0">
      <p className="text-[10px] font-bold text-slate-400  tracking-[0.05em] mb-0.5">{label}</p>
      <p className="text-[13px] font-bold text-slate-700 truncate tracking-tight">{value}</p>
    </div>
  </div>
);


function parseCustomerDateTime(dateVal?: any): Date {
  if (!dateVal) return new Date();
  if (dateVal instanceof Date) return dateVal;
  let str = String(dateVal).trim().replace(" ", "T");
  if (str.includes("T") && !str.endsWith("Z") && !str.includes("+") && !/[0-9]-[0-9]{2}:[0-9]{2}$/.test(str)) {
    const utcDate = new Date(str + "Z");
    if (!isNaN(utcDate.getTime())) return utcDate;
  }
  const parsed = new Date(str.includes("T") ? str : str + "T00:00:00");
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}



function fmtDateTime(dateVal?: any) {
  if (!dateVal) return "—";
  const d = parseCustomerDateTime(dateVal);
  const date = d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });
  return `${date} at ${time}`;
}

// ── Main page ───────────────────────────────────────────────────────────────
export default function CustomerDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { getData } = useApi();
  const { customer: customerApi } = useBusinessApi();
  const { showToast } = useToast();
  const { setBottomActions } = useHeader();

  const [customer, setCustomer] = useState<CustomerRecord | null>(null);
  const [recordLoading, setRecordLoading] = useState(true);

  // Tab & modal state
  const [activeTab, setActiveTab] = useState(0);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [showPayment, setShowPayment] = useState(false);
  const [showInvoice, setShowInvoice] = useState(false);

  const [viewValue, setViewValue] = useState<{ label: string, value: string } | null>(null);
  const [clearingHistory, setClearingHistory] = useState<any[]>([]);
  const [clearingLoading, setClearingLoading] = useState(false);
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [customerOrders, setCustomerOrders] = useState<any[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [, setStats] = useState<any>(null);

  // Custom Fields state
  const [customFieldDefs, setCustomFieldDefs] = useState<CustomerCustomFieldDefinition[]>([]);
  const [customFieldValues, setCustomFieldValues] = useState<CustomerCustomFieldValue[]>([]);
  const [cfLoading, setCfLoading] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState<string>('');
  const [cfSaving, setCfSaving] = useState(false);

  const fetchCustomerDetail = () => {
    if (!id) return;
    getData(`${ENDPOINTS.CUSTOMERS}/by/id/${localStorage.getItem('shop_id') || SHOP_ID}/${id}`).then((res) => {
      if (res) setCustomer(Array.isArray(res.data) ? res.data[0] : res.data);
    });
    setOrdersLoading(true);
    getData(`${ENDPOINTS.ORDERS}/by/customer/${localStorage.getItem('shop_id') || SHOP_ID}/${id}`, undefined, { cacheKey: `customer-orders-${id}-${Date.now()}` }).then((res) => {
      console.log('ORDERS RAW RES:', res);
      if (res && res.data) {
        let actualData = res.data;
        if (typeof actualData === 'object' && !Array.isArray(actualData) && 'datas' in actualData) {
          actualData = actualData.datas;
        }
        const orders = Array.isArray(actualData) ? actualData : [actualData];
        setCustomerOrders(orders);
      }
      setOrdersLoading(false);
    });
    getData(`${ENDPOINTS.ANALYTICS_CUSTOMER}/${id}`, { shop_id: SHOP_ID }).then((statsRes) => {
      const statsData = statsRes?.data ?? statsRes;
      const statsObj = statsData?.customer ?? statsData;
      if (statsObj) {
        setStats(statsObj);
      }
    });
    setClearingLoading(true);
    customerApi.getClearingHistoryById(localStorage.getItem('shop_id') || SHOP_ID, id).then((res) => {
      if (res && res.data) {
        let actualData = res.data;
        if (typeof actualData === 'object' && !Array.isArray(actualData) && 'datas' in actualData) {
          actualData = actualData.datas;
        }
        setClearingHistory(Array.isArray(actualData) ? actualData : [actualData]);
      }
      setClearingLoading(false);
    });
  };

  useEffect(() => {
    setBottomActions(
      <div className="flex items-center justify-end w-full animate-in fade-in slide-in-from-right-4 duration-300 gap-2">
        <button 
          disabled={!customer || Number(customer.outstanding_infos?.amount ?? customer.outstanding ?? customer.datas?.outstanding_balance ?? 0) <= 0}
          onClick={() => {
            setShowPayment(true);
          }}
          className="px-6 h-8 border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-xs font-bold transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          Record payment
        </button>
        <button 
          type="button"
          onClick={() => navigate("/customers")}
          className="px-6 h-8 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold text-xs hover:bg-slate-50 transition-all flex items-center shadow-sm"
        >
          Clear
        </button>
      </div>
    );
    return () => setBottomActions(null);
  }, [setBottomActions, navigate, customer, setShowPayment]);

  useEffect(() => {
    if (!id) return;
    setRecordLoading(true);
    customerApi.getCustomerById(localStorage.getItem('shop_id') || SHOP_ID, id).then((res) => {
      if (res) setCustomer(Array.isArray(res.data) ? res.data[0] : res.data);
      setRecordLoading(false);
    });
    // Also fetch orders to compute stats on initial load
    getData(`${ENDPOINTS.ORDERS}/by/customer/${localStorage.getItem('shop_id') || SHOP_ID}/${id}`, undefined, { cacheKey: `customer-orders-init-${id}-${Date.now()}` }).then((res) => {
      if (res && res.data) {
        let actualData = res.data;
        if (typeof actualData === 'object' && !Array.isArray(actualData) && 'datas' in actualData) {
          actualData = actualData.datas;
        }
        const orders = Array.isArray(actualData) ? actualData : [actualData];
        const salesCount = orders.length;
        const salesValue = orders.reduce((sum: number, o: any) => sum + (Number(o.total_sellprice ?? o.calculation_infos?.total ?? o.item_infos?.total_order_amount ?? o.total_amount ?? o.total ?? 0)), 0);
        setStats({ total_sales_count: salesCount, total_sales_value: salesValue });
      }
    });
  }, [id, getData]);

  useEffect(() => {
    if (activeTab === 1 && id) { // Index 1 is Purchases
      setOrdersLoading(true);
      getData(`${ENDPOINTS.ORDERS}/by/customer/${localStorage.getItem('shop_id') || SHOP_ID}/${id}`, undefined, { cacheKey: `customer-orders-${id}-${Date.now()}` }).then((res) => {
        if (res && res.data) {
          let actualData = res.data;
          if (typeof actualData === 'object' && !Array.isArray(actualData) && 'datas' in actualData) {
            actualData = actualData.datas;
          }
          const orders = Array.isArray(actualData) ? actualData : [actualData];
          setCustomerOrders(orders);
          // Compute stats from the fetched orders
          const salesCount = orders.length;
          const salesValue = orders.reduce((sum: number, o: any) => sum + (Number(o.total_sellprice ?? o.calculation_infos?.total ?? o.item_infos?.total_order_amount ?? o.total_amount ?? o.total ?? 0)), 0);
          setStats({ total_sales_count: salesCount, total_sales_value: salesValue });
        }
        setOrdersLoading(false);
      });
    }
  }, [activeTab, id, getData]);

  useEffect(() => {
    if (activeTab === 2 && id) { // Index 2 is Clearing History
      setClearingLoading(true);
      customerApi.getClearingHistoryById(localStorage.getItem('shop_id') || SHOP_ID, id).then((res) => {
        if (res && res.data) {
          let actualData = res.data;
          if (typeof actualData === 'object' && !Array.isArray(actualData) && 'datas' in actualData) {
            actualData = actualData.datas;
          }
          setClearingHistory(Array.isArray(actualData) ? actualData : [actualData]);
        }
        setClearingLoading(false);
      });
    }
  }, [activeTab, id, getData]);

  // Load custom field definitions + values on mount / id change
  useEffect(() => {
    if (!id) return;
    setCfLoading(true);
    Promise.all([
      customerCustomFieldsApi.getAllFields(localStorage.getItem('shop_id') || SHOP_ID),
      customerCustomFieldsApi.getValuesByCustomer(localStorage.getItem('shop_id') || SHOP_ID, id)
    ]).then(([defs, vals]) => {
      setCustomFieldDefs(defs);
      setCustomFieldValues(vals);
    }).finally(() => setCfLoading(false));
  }, [id]);

  const handleSaveCustomField = async (fieldId: string) => {
    if (!id) return;
    setCfSaving(true);
    try {
      await customerCustomFieldsApi.upsertValue({
        shop_id: localStorage.getItem('shop_id') || SHOP_ID,
        customer_id: id,
        value_infos: [{
          field_id: fieldId,
          value: editingValue,
        }],
      });
      setCustomFieldValues((prev) => {
        const existing = prev.findIndex((v) => v.field_id === fieldId);
        if (existing >= 0) {
          const updated = [...prev];
          updated[existing] = { ...updated[existing], value: editingValue };
          return updated;
        }
        return [...prev, { shop_id: localStorage.getItem('shop_id') || SHOP_ID, customer_id: id, field_id: fieldId, value: editingValue }];
      });
      showToast('Additional information updated', 'success');
    } catch {
      showToast('Failed to update field', 'error');
    } finally {
      setCfSaving(false);
      setEditingFieldId(null);
    }
  };

  async function handleDelete() {
    const targetId = customer?.id || id;
    if (!targetId) return;

    setDeleting(true);
    try {
      const res = await customerApi.deleteCustomer(localStorage.getItem('shop_id') || SHOP_ID, targetId);
      if (res) {
        showToast("Customer deleted successfully!", "success");
        setTimeout(() => navigate("/customers-Summary"), 1500);
      } else {
        showToast("Failed to delete customer. Please try again.", "error");
      }
    } catch (error: any) {
      console.error("Delete error:", error);
      showToast(error?.message || "An unexpected error occurred.", "error");
    } finally {
      setDeleting(false);
      setShowDeleteModal(false);
    }
  }

  if (recordLoading) {
    return <SkeletonLoader variant="detail" />;
  }

  if (!customer) {
    return (
      <div className="text-center py-20 space-y-4">
        <p className="text-slate-500">Customer not found.</p>
        <div className="flex justify-center"><CustomerSearch /></div>
      </div>
    );
  }

  const datas = customer.datas ?? {};
  const name = customer.name || "Unknown Customer";
  const initials = name.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2);
  // Support both new nested and legacy flat shapes
  const customerUiId = customer.ui_id || (customer as any).customer_ui_id || (customer.id ? customer.id.slice(0, 8).toUpperCase() : "");
  const customerCreatedDate = customer.created_at || (customer as any).createdAt || datas.created_at;
  const customerEmail = (customer as any).contact_infos?.email || customer.email || "";
  const customerPhone = (customer as any).contact_infos?.mobile_number || customer.mobile_number || "";
  const customerCreditLimit = (customer as any).credit_infos?.limit ?? customer.credit_limit ?? 0;
  const rawCreditTerms =
    (customer as any).credit_infos?.terms ||
    (customer as any).credit_terms ||
    datas.payment_cycle ||
    datas.credit_terms ||
    "";
  const formatCreditTerms = (terms: string) => {
    if (!terms) return "—";
    return String(terms)
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };
  const customerCreditTerms = formatCreditTerms(rawCreditTerms);
  const customerLocationInfos = (customer as any).location_infos || {};
  const customerAddress = customerLocationInfos.full_address || (datas.address as any)?.full_address || "";
  const customerZipcode = customerLocationInfos.zipcode || (datas.address as any)?.zip_code || "";
  const customerCreditNotes = (customer as any).credit_infos?.notes || datas.additional_notes || "";



  return (
    <>
      <style>{`
        @keyframes slideUp { from { transform: translateY(50px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes slideIn { from { transform: translateX(400px); } to { transform: translateX(0); } }
      `}</style>

      <div className="flex-1 flex flex-col min-h-0 h-full bg-slate-50/50 font-sans overflow-hidden relative">
        
        {/* Profile Header Card */}
        <div className="flex-none p-1 pb-0">
          <ProfileHeaderCard
            name={name}
            initials={initials}
            subText={`Customer ID: ${customerUiId}`}
            infoItems={[
              ...(customerCreatedDate ? [{ icon: Calendar, text: fmtDateTime(customerCreatedDate) }] : []),
              { icon: Mail, text: customerEmail || "No email" },
              { icon: Phone, text: customerPhone || "No phone" }
            ]}
            actions={
              <div className="flex items-center gap-1.5">
                <button
                  className="w-8 h-8 flex items-center justify-center bg-[#25D366] text-white rounded-lg hover:bg-[#20bd5a] transition-all shadow-md shadow-emerald-100 active:scale-95"
                  title="WhatsApp"
                >
                  <BiLogoWhatsapp size={16} />
                </button>
                <button
                  onClick={() => navigate(`/customers/${id}/edit`)}
                  className="w-8 h-8 flex items-center justify-center bg-white border border-slate-200 text-slate-600 rounded-lg hover:text-blue-600 hover:border-blue-100 transition-all shadow-sm active:scale-95"
                  title="Edit Profile"
                >
                  <Pencil size={14} />
                </button>
                <button
                  onClick={() => setShowDeleteModal(true)}
                  className="w-8 h-8 flex items-center justify-center bg-white border border-slate-200 text-slate-300 rounded-lg hover:text-rose-600 hover:border-rose-100 transition-all shadow-sm active:scale-95"
                  title="Delete Customer"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            }
          />
        </div>

        {/* Tabs Navigation & Quick Stats Grid (pinned) */}
        <div className="flex-none px-1 py-2 space-y-2">
          <div className="flex gap-2 p-1 bg-slate-100/50 w-fit max-w-full overflow-x-auto no-scrollbar rounded-lg border border-slate-200/50">
            {["Overview", "Sales", "Payment Ledger"].map((tab, i) => (
              <button
                key={tab}
                onClick={() => setActiveTab(i)}
                className={`px-4 py-1.5 text-[11px] font-bold rounded-lg transition-all whitespace-nowrap shrink-0 ${activeTab === i
                  ? "bg-blue-600 text-white shadow-md shadow-blue-100"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
                  }`}
              >
                {tab}
              </button>
            ))}
          </div>


        </div>

        {/* Tab Panels (scrollable or flex-locked depending on active tab) */}
        <div className={`flex-1 min-h-0 ${activeTab === 1 || activeTab === 2 ? "flex flex-col overflow-hidden" : "overflow-y-auto custom-scrollbar"} px-1 pb-24 md:pb-6`}>
          <div className={`animate-in fade-in slide-in-from-bottom-4 duration-500 ${activeTab === 1 || activeTab === 2 ? "flex flex-col flex-1 min-h-0 h-full" : ""}`}>
            {/* TAB 0 — General Info */}
            {activeTab === 0 && (
              <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
                {/* Main Content Column */}
                <div className="xl:col-span-3 space-y-4">
                  {/* Primary & Dynamic Fields */}
                  <SectionCard className="rounded-lg border-slate-200 shadow-sm p-4 overflow-hidden relative">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-blue-50/50 rounded-full -mr-16 -mt-16 blur-3xl -z-0" />
                    <div className="relative z-10">
                      <div className="flex items-center gap-2 mb-4">
                        <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-100">
                          <User size={16} />
                        </div>
                        <h2 className="text-[10px] font-black text-slate-800  tracking-[0.15em]">Primary & Dynamic Fields</h2>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-y-6 gap-x-8">
                        {/* Always show key fields first */}
                        <DetailItem
                          icon={User} label="Full Name" value={name}
                          onClick={() => setViewValue({ label: "Full Name", value: name })}
                        />
                        <DetailItem
                          icon={Database} label="Customer ID" value={customerUiId}
                          onClick={() => setViewValue({ label: "Customer ID", value: customerUiId })}
                        />
                        <DetailItem
                          icon={Mail} label="Email Address" value={customerEmail || "—"}
                          onClick={() => setViewValue({ label: "Email Address", value: customerEmail || "—" })}
                        />
                        <DetailItem
                          icon={Phone} label="Phone Number" value={customerPhone || "—"}
                          onClick={() => setViewValue({ label: "Phone Number", value: customerPhone || "—" })}
                        />
                        <DetailItem
                          icon={CreditCard} label="Credit Limit" value={fmt(customerCreditLimit)}
                          onClick={() => setViewValue({ label: "Credit Limit", value: fmt(customerCreditLimit) })}
                        />
                        <DetailItem
                          icon={Clock} label="Credit Terms" value={customerCreditTerms}
                          onClick={() => setViewValue({ label: "Credit Terms", value: customerCreditTerms })}
                        />
                        {customerCreatedDate && (
                          <DetailItem
                            icon={Calendar} label="Date & Time" value={fmtDateTime(customerCreatedDate)}
                            onClick={() => setViewValue({ label: "Date & Time", value: fmtDateTime(customerCreatedDate) })}
                          />
                        )}

                        {/* Dynamically render all other fields */}
                        {Object.entries(datas).map(([key, val]) => {
                          // Skip fields we already showed or internal ones
                          if (["name", "email", "mobile_number", "credit_limit", "credit_terms", "payment_cycle", "is_active", "shop_id", "id", "ui_id", "created_at", "updated_at", "datas", "address"].includes(key)) return null;

                          // Format key: snake_case to Title Case
                          const label = key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                          return (
                            <DetailItem
                              key={key}
                              icon={Database}
                              label={label}
                              value={String(val ?? "—")}
                              onClick={() => setViewValue({ label, value: String(val ?? "—") })}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </SectionCard>  

                  {/* Address Card */}
                  <SectionCard className="rounded-lg border-slate-200 shadow-sm p-6 overflow-hidden relative">
                    <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-50/50 rounded-full -mr-12 -mt-12 blur-2xl -z-0" />
                    <div className="relative z-10">
                      <div className="flex items-center gap-2.5 mb-6">
                        <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center text-white shadow-lg shadow-emerald-100">
                           <MapPin size={16} />
                        </div>
                        <h2 className="text-[10px] font-black text-slate-800  tracking-[0.15em]">Registered Address</h2>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <div className="md:col-span-2">
                          <p className="text-[10px] font-bold text-slate-400   mb-1.5 text-xs font-semibold">Registered Address</p>
                          <p className="text-sm font-semibold text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-100">
                            {customerAddress || "No address provided."}
                          </p>
                        </div>
                        <div className="space-y-4">
                          <div>
                            <p className="text-[10px] font-bold text-slate-400   mb-1.5 text-xs font-semibold">Zip Code</p>
                            <p className="text-sm font-bold font-mono text-slate-700 tracking-tight bg-slate-50 p-3 rounded-lg border border-slate-100 flex items-center h-[46px]">
                              {customerZipcode || "—"}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </SectionCard>

                  {/* Custom Attributes Card */}
                  {customFieldDefs.length > 0 && (
                    <SectionCard className="rounded-lg border-slate-200 shadow-sm p-5 relative">
                      <div className="flex items-center gap-2 mb-5">
                        <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shadow-lg shadow-indigo-100">
                          <Layers size={16} />
                        </div>
                        <h2 className="text-[10px] font-black text-slate-800 tracking-[0.15em]">ADDITIONAL INFORMATION</h2>
                      </div>
                      {cfLoading ? (
                        <div className="py-8 flex justify-center"><Loader /></div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {customFieldDefs.map((field) => {
                            const currentVal = customFieldValues.find((v) => v.field_id === field.id);
                            const isEditing = editingFieldId === field.id;
                            return (
                              <div
                                key={field.id}
                                className={`group relative p-4 rounded-xl border transition-all ${
                                  isEditing
                                    ? 'border-indigo-200 bg-indigo-50/40'
                                    : 'border-slate-100 bg-white hover:border-indigo-100 hover:bg-indigo-50/20'
                                }`}
                              >
                                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">
                                  {field.label_name}
                                  {field.required && <span className="text-rose-400 ml-0.5">*</span>}
                                </p>

                                {isEditing ? (
                                  <div className="flex items-center gap-1.5 mt-1">
                                    {(field.type?.toLowerCase() === 'boolean' || field.type?.toLowerCase() === 'bool' || field.type?.toLowerCase() === 'checkbox' || isBoolTrue(currentVal?.value) || isBoolFalse(currentVal?.value)) ? (
                                      <div className="flex items-center gap-4 flex-1 py-1">
                                        <label className="flex items-center gap-1.5 cursor-pointer select-none">
                                          <input
                                            type="checkbox"
                                            checked={isBoolTrue(editingValue)}
                                            onChange={(e) => setEditingValue(e.target.checked ? 'true' : 'false')}
                                            className="w-4 h-4 rounded text-indigo-600 accent-indigo-600 cursor-pointer"
                                          />
                                          <span className="text-xs font-semibold text-slate-700">Yes</span>
                                        </label>
                                        <label className="flex items-center gap-1.5 cursor-pointer select-none">
                                          <input
                                            type="checkbox"
                                            checked={isBoolFalse(editingValue) || (!isBoolTrue(editingValue) && editingValue !== '')}
                                            onChange={(e) => setEditingValue(e.target.checked ? 'false' : 'true')}
                                            className="w-4 h-4 rounded text-indigo-600 accent-indigo-600 cursor-pointer"
                                          />
                                          <span className="text-xs font-semibold text-slate-700">No</span>
                                        </label>
                                      </div>
                                    ) : (
                                      <input
                                        autoFocus
                                        type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                                        value={editingValue}
                                        onChange={(e) => setEditingValue(e.target.value)}
                                        className="flex-1 h-8 px-2 text-xs font-semibold bg-white border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-200 transition-all"
                                      />
                                    )}
                                    <button
                                      onClick={() => handleSaveCustomField(field.id)}
                                      disabled={cfSaving}
                                      className="w-7 h-7 flex items-center justify-center bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-all active:scale-90 disabled:opacity-60"
                                    >
                                      {cfSaving ? <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Check size={12} />}
                                    </button>
                                    <button
                                      onClick={() => { setEditingFieldId(null); setEditingValue(''); }}
                                      className="w-7 h-7 flex items-center justify-center bg-slate-100 text-slate-500 rounded-lg hover:bg-slate-200 transition-all active:scale-90"
                                    >
                                      <XIcon size={12} />
                                    </button>
                                  </div>
                                ) : (
                                  <div
                                    className="flex items-center justify-between mt-1 cursor-pointer"
                                    onClick={() => {
                                      setEditingFieldId(field.id);
                                      setEditingValue(currentVal?.value ?? ((field.type?.toLowerCase() === 'boolean' || field.type?.toLowerCase() === 'bool' || field.type?.toLowerCase() === 'checkbox' || isBoolTrue(currentVal?.value) || isBoolFalse(currentVal?.value)) ? 'false' : ''));
                                    }}
                                  >
                                    <p className="text-sm font-bold text-slate-700 truncate">
                                      {(field.type?.toLowerCase() === 'boolean' || field.type?.toLowerCase() === 'bool' || field.type?.toLowerCase() === 'checkbox' || isBoolTrue(currentVal?.value) || isBoolFalse(currentVal?.value)) ? (
                                        isBoolTrue(currentVal?.value) ? (
                                          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Yes</span>
                                        ) : (
                                          <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-slate-100 text-slate-500 border border-slate-200">No</span>
                                        )
                                      ) : (
                                        currentVal?.value || <span className="text-slate-300 font-medium italic">Click to set value</span>
                                      )}
                                    </p>
                                    <Pencil size={11} className="text-slate-300 group-hover:text-indigo-400 transition-colors ml-2 shrink-0" />
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </SectionCard>
                  )}
                </div>

                {/* Sidebar Column */}
                <div className="space-y-5">
                  {/* Business Classification */}
                  <SectionCard className="rounded-lg border-slate-200 shadow-sm p-5 bg-gradient-to-br from-white to-blue-50/30">
                    <div className="flex items-center gap-2.5 mb-5">
                      <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-lg shadow-blue-100">
                        <Tag size={16} />
                      </div>
                      <h2 className="text-[10px] font-black text-slate-800  tracking-[0.15em]">Business Identity</h2>
                    </div>
                    <div className="space-y-3">
                      <div className="p-3.5 rounded-lg bg-white border border-slate-100 shadow-sm flex justify-between items-center">
                        <span className="text-[10px] font-bold text-slate-400  ">Type</span>
                        <span className="text-[12px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md">{String(datas.customer_type || "Normal")}</span>
                      </div>
                    </div>
                  </SectionCard>

                  {/* Notes Card */}
                  <SectionCard className="rounded-lg border-slate-200 shadow-sm p-6 bg-slate-50/50 flex-1">
                    <div className="flex items-center gap-2.5 mb-4">
                      <div className="w-8 h-8 rounded-lg bg-slate-800 flex items-center justify-center text-white shadow-lg shadow-slate-200">
                        <FileText size={16} />
                      </div>
                      <h2 className="text-[10px] font-black text-slate-800  tracking-[0.15em]">Internal Notes</h2>
                    </div>
                    <div className="relative">
                      <div className="absolute left-0 top-0 bottom-0 w-1 bg-slate-200 rounded-full" />
                      <p className="pl-4 text-[13px] font-medium text-slate-500 leading-relaxed italic break-words">
                        {customerCreditNotes || "No internal notes registered for this customer."}
                      </p>
                    </div>
                  </SectionCard>
                </div>
              </div>
            )}

            {/* TAB 1 — Sales */}
            {activeTab === 1 && (
              <CustomerPurchasesTable
                rows={customerOrders}
                loading={ordersLoading}
                onNavigateToSale={(orderId) => navigate(`/sales/${orderId}`)}
                customer={customer}
                onRefresh={fetchCustomerDetail}
              />
            )}

            {/* TAB 2 — Payment Ledger */}
            {activeTab === 2 && (() => {
              // Build initial credit map from customerOrders
              const orderInitMap = new Map<string, number>();
              (customerOrders || []).forEach((o: any) => {
                const uId = String(o.ui_id || '').trim().toUpperCase();
                const rawId = String(o.id || '').trim().toUpperCase();
                const invNo = String(o.invoice_no || '').trim().toUpperCase();

                const payInfos = o.payment_infos;
                let onCredit = 0;
                let nonCreditPaid = 0;

                if (Array.isArray(payInfos)) {
                  payInfos.forEach((p: any) => {
                    const m = String(p.mode || p.method || '').toUpperCase();
                    const a = Number(p.amount ?? p.value ?? 0);
                    if (m.includes('CREDIT')) onCredit += a;
                    else nonCreditPaid += a;
                  });
                } else if (typeof payInfos === 'object' && payInfos !== null) {
                  Object.entries(payInfos).forEach(([k, v]) => {
                    const m = String(k).toUpperCase();
                    const a = Number(typeof v === 'object' && v !== null ? (v as any).amount : v) || 0;
                    if (m.includes('CREDIT')) onCredit += a;
                    else nonCreditPaid += a;
                  });
                }
                const orderTotal = Number(o.calculation_infos?.total ?? o.total_sellprice ?? o.grand_total ?? o.total_amount ?? 0);

                const initialDue = onCredit > 0 ? onCredit : (orderTotal > 0 ? Math.max(0, orderTotal - nonCreditPaid) : Number(o.pending_amount || 0));

                if (uId) orderInitMap.set(uId, initialDue);
                if (rawId) orderInitMap.set(rawId, initialDue);
                if (invNo) orderInitMap.set(invNo, initialDue);
              });

              // Sort clearingHistory chronologically (oldest first) to accurately track per-invoice running balances
              const sorted = [...(clearingHistory || [])].sort((a, b) => {
                const tA = new Date(a.created_at || a.date || a.additional_infos?.timestamp || 0).getTime();
                const tB = new Date(b.created_at || b.date || b.additional_infos?.timestamp || 0).getTime();
                return tA - tB;
              });

              const runningInvBalance = new Map<string, number>();
              const entryBalanceMap = new Map<any, number>();

              sorted.forEach((h, idx) => {
                let addInfos = h.additional_infos || {};
                if (typeof addInfos === 'string') {
                  try { addInfos = JSON.parse(addInfos); } catch (e) { addInfos = {}; }
                }

                const invKey = String(addInfos.invoice_no || h.invoice_no || h.reference_no || h.ref_no || addInfos.entity_id || h.entity_id || '').trim().toUpperCase();

                const isRefund = h.type === 'SALES_RETURN' || h.type === 'REFUND' || h.entity_name?.toLowerCase().includes('return') || h.notes?.toLowerCase().includes('refund') || h.notes?.toLowerCase().includes('return');
                const isInitialBilled = String(h.notes || addInfos.notes || '').toLowerCase().includes('billed (on credit)') || 
                                        String(h.notes || addInfos.notes || '').toLowerCase().includes('billed on credit') || 
                                        String(h.notes || addInfos.notes || '').toLowerCase().includes('initial payment') ||
                                        addInfos.is_initial === true ||
                                        addInfos.type === 'INCREMENT';
                const isCreditAddition = isInitialBilled || String(h.notes || addInfos.notes || '').toLowerCase().includes('added to credit') || h.type === 'INCREMENT';

                const outBefore = addInfos.outstanding_before ?? h.cleared_infos?.outstanding_before ?? 0;
                const outAfter = addInfos.outstanding_after ?? h.cleared_infos?.outstanding_after ?? 0;
                const defaultClearedAmount = outBefore > outAfter ? (outBefore - outAfter) : 0;
                
                let displayAmount = 0;
                if (isInitialBilled) {
                  displayAmount = Number(addInfos.paid_amount ?? addInfos.cleared_amount ?? 0);
                  if (!displayAmount && Array.isArray(h.payment_infos)) {
                    displayAmount = h.payment_infos.filter((p: any) => !String(p.method || p.mode).toUpperCase().includes('CREDIT')).reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
                  }
                } else if (isCreditAddition) {
                  displayAmount = 0;
                } else {
                  displayAmount = Number(addInfos.cleared_amount ?? addInfos.paid_amount ?? h.cleared_amount ?? h.amount ?? defaultClearedAmount);
                }

                if (displayAmount === 0 && isRefund && h.notes) {
                  const match = h.notes.match(/Refund amount:\s*([0-9.]+)/i);
                  if (match && match[1]) {
                    displayAmount = parseFloat(match[1]) || 0;
                  }
                }

                let rowInvOutstanding = 0;

                if (invKey) {
                  let initialCreditForOrder = orderInitMap.get(invKey);
                  const orderTotal = Number(addInfos.total_amount ?? 0);
                  const paidUpfront = Number(addInfos.paid_amount ?? addInfos.cleared_amount ?? displayAmount ?? 0);
                  const isFullyPaidUpfront = (orderTotal > 0 && paidUpfront >= orderTotal) || (orderInitMap.has(invKey) && orderInitMap.get(invKey) === 0);

                  if (isFullyPaidUpfront) {
                    rowInvOutstanding = 0;
                    runningInvBalance.set(invKey, 0);
                  } else {
                    if (initialCreditForOrder === undefined || isNaN(initialCreditForOrder)) {
                      if (addInfos.invoice_outstanding !== undefined && addInfos.invoice_outstanding !== null) {
                        initialCreditForOrder = Number(addInfos.invoice_outstanding);
                      } else if (orderTotal > 0) {
                        initialCreditForOrder = Math.max(0, orderTotal - paidUpfront);
                      } else {
                        initialCreditForOrder = isCreditAddition ? Number(h.cleared_infos?.outstanding_after ?? h.outstanding_amount ?? 0) : displayAmount;
                      }
                    }

                    if (isCreditAddition) {
                      const effectiveCredit = (orderTotal > 0 && paidUpfront > 0) ? Math.max(0, orderTotal - paidUpfront) : initialCreditForOrder;
                      runningInvBalance.set(invKey, effectiveCredit);
                      rowInvOutstanding = effectiveCredit;
                    } else {
                      const currentBal = runningInvBalance.has(invKey) ? runningInvBalance.get(invKey)! : initialCreditForOrder;
                      const newBal = Math.max(0, currentBal - displayAmount);
                      runningInvBalance.set(invKey, newBal);
                      rowInvOutstanding = newBal;
                    }
                  }
                } else {
                  rowInvOutstanding = Number((outAfter || h.outstanding_amount) ?? 0);
                }

                // Key by object reference so order/filtering never causes index mismatch
                entryBalanceMap.set(h, rowInvOutstanding);
                if (h.id) entryBalanceMap.set(h.id, rowInvOutstanding);
                if (h._id) entryBalanceMap.set(h._id, rowInvOutstanding);
                if (h.id) entryBalanceMap.set(String(h.id), rowInvOutstanding);
                if (h._id) entryBalanceMap.set(String(h._id), rowInvOutstanding);
                entryBalanceMap.set(idx, rowInvOutstanding);
              });

              const filteredHistory = clearingHistory.filter((h) => {
                if (!ledgerSearch.trim()) return true;
                const q = ledgerSearch.toLowerCase();
                const addInfos = h.additional_infos || {};
                const invoiceStr = String(addInfos.invoice_no || h.invoice_no || h.reference_no || h.ref_no || h.entity_id || "").toLowerCase();
                const notes = String(h.notes || "").toLowerCase();
                const paymentInfos = h.payment_infos || [];
                const methods = paymentInfos.map((p: any) => String(p.method || "").toLowerCase()).join(" ") + String(h.payment_method || h.method || "").toLowerCase();
                const amounts = paymentInfos.map((p: any) => String(p.amount || "").toLowerCase()).join(" ") + String(h.cleared_amount ?? h.amount ?? "").toLowerCase();
                const clearedAmt = String(addInfos.cleared_amount ?? addInfos.paid_amount ?? 0).toLowerCase();
                return invoiceStr.includes(q) || notes.includes(q) || methods.includes(q) || amounts.includes(q) || clearedAmt.includes(q);
              });

              return (
                <div className="space-y-4 animate-in fade-in duration-300 h-full overflow-y-auto">
                  <div className="flex items-center justify-between gap-3 bg-white p-3 rounded-lg border border-slate-100 shadow-sm">
                    <SearchBar
                      size="sm"
                      value={ledgerSearch}
                      onChange={(e) => setLedgerSearch(e.target.value)}
                      onClear={() => setLedgerSearch("")}
                      placeholder="Search invoice no., ref no., payment mode..."
                      className="flex-1 max-w-sm"
                    />
                    <span className="text-[11px] font-bold text-slate-500 bg-slate-50 border border-slate-100 px-2.5 py-1 rounded-md">
                      {filteredHistory.length} Recorded Payment{filteredHistory.length !== 1 ? 's' : ''}
                    </span>
                  </div>

                  <SectionCard title="Outstanding Cleared History" className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200">
                            <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Date</th>
                            <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Ref / Invoice No</th>
                            <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Amount</th>
                            <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Invoice Outstanding</th>
                            <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Payment Mode</th>
                            <th className="px-4 py-3 text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {clearingLoading ? (
                            <tr><td colSpan={6} className="p-8 text-center text-slate-400 text-sm font-semibold">Loading history...</td></tr>
                          ) : filteredHistory.length === 0 ? (
                            <tr><td colSpan={6} className="p-8 text-center text-slate-400 text-sm font-semibold">
                              {ledgerSearch ? `No records found matching "${ledgerSearch}".` : "No cleared records found."}
                            </td></tr>
                          ) : (
                            filteredHistory.map((h, i) => {
                              let addInfos = h.additional_infos || {};
                              if (typeof addInfos === 'string') {
                                try { addInfos = JSON.parse(addInfos); } catch (e) { addInfos = {}; }
                              }

                              const isRefund = h.type === 'SALES_RETURN' || h.type === 'REFUND' || h.entity_name?.toLowerCase().includes('return') || h.notes?.toLowerCase().includes('refund') || h.notes?.toLowerCase().includes('return');
                              const isInitialBilled = String(h.notes || addInfos.notes || '').toLowerCase().includes('billed (on credit)') || 
                                                      String(h.notes || addInfos.notes || '').toLowerCase().includes('billed on credit') || 
                                                      String(h.notes || addInfos.notes || '').toLowerCase().includes('initial payment') ||
                                                      addInfos.is_initial === true ||
                                                      addInfos.type === 'INCREMENT';
                              const isCreditAddition = isInitialBilled || String(h.notes || addInfos.notes || '').toLowerCase().includes('added to credit') || h.type === 'INCREMENT';
                              
                              const outBefore = addInfos.outstanding_before ?? h.cleared_infos?.outstanding_before ?? 0;
                              const outAfter = addInfos.outstanding_after ?? h.cleared_infos?.outstanding_after ?? 0;
                              const defaultClearedAmount = outBefore > outAfter ? (outBefore - outAfter) : 0;
                              
                              let displayAmount = 0;
                              if (isInitialBilled) {
                                displayAmount = Number(addInfos.paid_amount ?? addInfos.cleared_amount ?? 0);
                                if (!displayAmount && Array.isArray(h.payment_infos)) {
                                  displayAmount = h.payment_infos.filter((p: any) => !String(p.method || p.mode).toUpperCase().includes('CREDIT')).reduce((s: number, p: any) => s + Number(p.amount || 0), 0);
                                }
                              } else if (isCreditAddition) {
                                displayAmount = 0;
                              } else {
                                displayAmount = Number(addInfos.cleared_amount ?? addInfos.paid_amount ?? h.cleared_amount ?? h.amount ?? defaultClearedAmount);
                              }
                              
                              if (displayAmount === 0 && isRefund && h.notes) {
                                const match = h.notes.match(/Refund amount:\s*([0-9.]+)/i);
                                if (match && match[1]) {
                                  displayAmount = parseFloat(match[1]) || 0;
                                }
                              }

                              let displayNotes = h.notes || (isRefund ? 'Customer refund' : '—');
                              if (displayNotes) {
                                displayNotes = displayNotes.replace(/\s*\((?:Return|Exchange):\s*[^)]+\)/gi, '');
                                displayNotes = displayNotes.replace(/([0-9]+\.[0-9]+)/g, (match: string) => {
                                  const parsed = parseFloat(match);
                                  return isNaN(parsed) ? match : parsed.toFixed(2);
                                });
                              }

                              const paymentInfos = h.payment_infos || [];
                              let methodStr = paymentInfos.length > 0
                                ? paymentInfos.map((p: any) => p.method || p.mode).join(", ")
                                : String(addInfos.payment_method || h.payment_method || h.method || "");

                              const notesStr = String(displayNotes || h.notes || addInfos.notes || "");
                              if (!methodStr || methodStr.toUpperCase() === "CASH") {
                                if (notesStr.toLowerCase().includes("(on credit)") || notesStr.toLowerCase().includes("on credit") || notesStr.toLowerCase().includes("on_credit")) {
                                  methodStr = "ON_CREDIT";
                                } else if (!methodStr) {
                                  methodStr = "CASH";
                                }
                              }

                              const isCreditMode = methodStr.toUpperCase().includes("ON_CREDIT") || methodStr.toUpperCase().includes("CREDIT");
                              const badgeColorClass = (isRefund || isCreditMode)
                                ? "bg-rose-50 text-rose-700"
                                : "bg-emerald-50 text-emerald-700";

                              return (
                                <tr key={h.id || i} className="hover:bg-slate-50/50 transition-colors">
                                  <td className="px-4 py-3 text-xs font-bold text-slate-600 whitespace-nowrap">
                                    {h.created_at || h.date ? new Date(h.created_at || h.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                                  </td>
                                  <td className="px-4 py-3 text-xs font-black text-indigo-600 whitespace-nowrap font-mono">
                                    {addInfos.invoice_no || h.reference_no || h.invoice_no || h.ref_no || h.entity_id || "—"}
                                  </td>
                                  <td className="px-4 py-3 text-sm font-black whitespace-nowrap">
                                    <span className={isRefund ? 'text-rose-600' : 'text-emerald-600'}>
                                      ₹{displayAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-sm text-slate-700 font-bold whitespace-nowrap">
                                    ₹{Number((entryBalanceMap.has(h) ? entryBalanceMap.get(h) : ((h.id && entryBalanceMap.has(h.id)) ? entryBalanceMap.get(h.id) : ((h._id && entryBalanceMap.has(h._id)) ? entryBalanceMap.get(h._id) : (outAfter || h.outstanding_amount)))) ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap">
                                    <span className={`text-[11px] font-black px-2.5 py-1 rounded-md uppercase tracking-wider flex items-center w-fit ${badgeColorClass}`}>
                                      {methodStr.replace(/_REFUND$/i, "").replace(/REFUND/i, "").replace(/_/g, " ").trim() || "CASH"}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-xs font-medium text-slate-500 whitespace-normal break-words" title={displayNotes}>
                                    {displayNotes}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </SectionCard>
                </div>
              );
            })()}



          </div>
        </div>

        {/* MODAL — View Full Value */}
        <Modal
          show={!!viewValue}
          onClose={() => setViewValue(null)}
          title={viewValue?.label || "Field Detail"}
          className="max-w-md"
        >
          <div className="p-4 bg-slate-50 rounded-lg border border-slate-100">
            <p className="text-sm font-bold text-slate-700 break-words leading-relaxed select-all">
              {viewValue?.value}
            </p>
          </div>
          <p className="mt-4 text-[10px] font-bold text-slate-400   text-center">
            Double click the text to select and copy
          </p>
        </Modal>

        {/* Bottom Action Bar */}
        {/* <BottomActionBar
          customerName={name}
          actions={[
            { label: "Send Invoice", icon: <Mail className="w-4 h-4" />, variant: "secondary", onClick: () => setShowInvoice(true) },
            { label: "Record Payment", icon: <Wallet className="w-4 h-4" />, variant: "success", onClick: () => setShowPayment(true) },
            { label: "Edit Customer", icon: <Pencil className="w-4 h-4" />, variant: "primary", onClick: () => navigate(`/customers/${id}/edit`) },
          ]}
        /> */}

        <RecordPaymentModal
          show={showPayment}
          onClose={() => setShowPayment(false)}
          customer={customer}
          onSuccess={() => {
            setShowPayment(false);
            fetchCustomerDetail();
          }}
        />

        {/* MODAL — Send Invoice */}
        <Modal show={showInvoice} onClose={() => setShowInvoice(false)} title="Send Invoice"
          footer={
            <>
              <button onClick={() => setShowInvoice(false)} className="px-5 py-2.5 border border-slate-200 rounded-lg text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
              <button onClick={() => { setShowInvoice(false); showToast("Invoice sent successfully!", "success"); }}
                className="flex items-center gap-2 px-5 py-2.5 bg-blue-500 hover:bg-blue-600 text-white rounded-lg text-sm font-semibold">
                <Mail className="w-4 h-4" /> Send Invoice
              </button>
            </>
          }
        >
          <div className="space-y-5">
            <FormInput label="Email Address" type="email" defaultValue={String(customer.email ?? "")} />
            <FormInput label="Subject" type="text" defaultValue="Invoice from inventQ" />
            <FormTextarea label="Message" defaultValue={`Dear ${name},\n\nPlease find attached your invoice.\n\nThank you!\n\nBest regards,\ninventQ Team`} style={{ minHeight: 120 }} />
          </div>
        </Modal>



        {/* Global Reusable Confirm Dialog */}
        <ConfirmDialog
          isOpen={showDeleteModal}
          onClose={() => setShowDeleteModal(false)}
          onConfirm={handleDelete}
          title="Delete Customer"
          description={`This action cannot be undone. This will permanently delete ${name} and all associated data.`}
          confirmText="Delete Customer"
          loading={deleting}
          type="danger"
          icon={Trash2}
        />
      </div>
    </>
  );
}

