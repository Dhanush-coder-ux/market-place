import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  Mail, Pencil, User, MapPin, Phone, Trash2,
  Store, Database, AlertCircle, Layers, Check, X as XIcon,
  Banknote, CreditCard, QrCode, Building2
} from "lucide-react";
import {
  SectionCard, DetailItem, InfoRow, Modal,
  ProfileHeaderCard
} from "@/components/common/SuperUI";
import { AntBadge } from "@/components/ui/AntBadge";
import { SearchBar } from "@/components/ui";
import Loader from "@/components/common/Loader";

import { useApi } from "@/context/ApiContext";
import { useToast } from "@/context/ToastContext";
import { useHeader } from "@/context/HeaderContext";
import { ENDPOINTS, SHOP_ID } from "@/services/endpoints";
import SkeletonLoader from "@/components/common/SkeletonLoader";
import type { SupplierRecord } from "@/types/api";
import { SearchSelect } from "@/components/inputbuilders/SearchSelect";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { SupplierPurchasesTable } from "@/components/common/HistoryTables";
import { supplierCustomFieldsApi } from "@/services/api/supplierCustomFields";
import { supplierApi } from "@/services/api/supplier";
import { purchaseApi } from "@/services/api/purchase";
import { getSupplierOutstanding } from "../type";
import type { SupplierCustomFieldDefinition, SupplierCustomFieldValue } from "../type";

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


const SupplierSearch = () => {
  const navigate = useNavigate();
  const { getData } = useApi();

  const fetchSuppliers = async (q: string) => {

    try {
      const res = await getData(`${ENDPOINTS.SUPPLIERS}/by/shop/${SHOP_ID}`, { limit: "8", q });
      const rawData = res?.data || [];
      const data = Array.isArray(rawData) ? rawData : (rawData?.datas ?? []);
      return data.map((s: any) => ({
        ...s,
        displayName: String(s.name || s.datas?.supplier_name || s.datas?.name || s.supplier_name || s.id)
      }));
    } catch { return []; }
  };

  return (
    <div className="w-full relative z-50">
      <SearchSelect
        labelKey="displayName"
        valueKey="id"
        fetchOptions={fetchSuppliers}
        placeholder="Search supplier by name / ID…"
        className="w-full"
        onChange={(val) => val && navigate(`/supplier/${val}`)}
      />
    </div>
  );
};

const TABS = ["General Info", "Purchases", "Payment Ledger"];

export default function SupplierDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { getData } = useApi();
  const { showToast } = useToast();
  const { setBottomActions } = useHeader();

  const [supplier, setSupplier] = useState<SupplierRecord | null>(null);
  const [analyticsStats, setAnalyticsStats] = useState<any>(null);

  const [recordLoading, setRecordLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(0);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [viewValue, setViewValue] = useState<{ label: string, value: string } | null>(null);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [purLoading, setPurLoading] = useState(false);

  // Custom Fields state
  const [customFieldDefs, setCustomFieldDefs] = useState<SupplierCustomFieldDefinition[]>([]);
  const [customFieldValues, setCustomFieldValues] = useState<SupplierCustomFieldValue[]>([]);
  const [cfLoading, setCfLoading] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState<string>('');
  const [cfSaving, setCfSaving] = useState(false);

  // Outstanding update state
  const [showOutstandingModal, setShowOutstandingModal] = useState(false);
  const [outstandingType, setOutstandingType] = useState<'INCREMENT' | 'DECREMENT' | 'DIRECT'>('INCREMENT');
  const [outstandingAmount, setOutstandingAmount] = useState<string>('');
  const [outstandingSaving, setOutstandingSaving] = useState(false);

  // Cleared History state
  const [clearedHistory, setClearedHistory] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [ledgerSearch, setLedgerSearch] = useState("");

  // Clear Outstanding Purchases state
  const [showClearModal, setShowClearModal] = useState(false);
  const [clearPurchases, setClearPurchases] = useState<any[]>([]);
  const [clearLoading, setClearLoading] = useState(false);
  const [clearSearch, setClearSearch] = useState("");
  const [selectedPurchase, setSelectedPurchase] = useState<any>(null);
  const [clearAmount, setClearAmount] = useState<string>('');
  const [clearPaymentMethod, setClearPaymentMethod] = useState<'CASH' | 'CARD' | 'UPI' | 'BANK'>('CASH');
  const [clearNotes, setClearNotes] = useState<string>('');
  const [clearSaving, setClearSaving] = useState(false);

  const fetchOutstandingPurchases = useCallback(async () => {
    if (!id) return;
    setClearLoading(true);
    try {
      const res = await purchaseApi.getPurchasesBySupplier(SHOP_ID, id, { outstanding: true, exclude_cancel: "true", exclude_draft: "true" });
      let purList = res?.data ? (Array.isArray(res.data) ? res.data : [res.data]) : [];
      if (res?.data?.datas) purList = res.data.datas;
      
      setClearPurchases(purList);
    } catch (e: any) {
      showToast(e?.message || "Failed to fetch outstanding purchases", "error");
    } finally {
      setClearLoading(false);
    }
  }, [id]);

  const handleClearOutstandingPayment = async () => {
    if (!selectedPurchase || !clearAmount || !id) return;
    const balance = Number(selectedPurchase.outstanding_amount || 0);
    const amountToPay = Number(clearAmount);

    if (isNaN(amountToPay) || amountToPay <= 0) {
      showToast("Please enter a valid payment amount greater than zero", "error");
      return;
    }
    if (balance <= 0) {
      showToast("This purchase has already been fully paid with ₹0.00 outstanding", "error");
      return;
    }
    if (amountToPay > balance) {
      showToast(`Payment amount cannot exceed purchase outstanding balance of ₹${balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`, "error");
      return;
    }

    setClearSaving(true);
    try {
      const purchaseId = selectedPurchase.purchase_id || selectedPurchase.id;
      const invoiceNo = selectedPurchase.invoice_no || selectedPurchase.ui_id;
      const notesStr = clearNotes.trim() || `Payment for purchase ${invoiceNo}`;

      // Call supplierApi.updateOutstanding to update supplier balance, record in ledger history, and reflect in purchase
      await supplierApi.updateOutstanding({
        id,
        shop_id: SHOP_ID,
        outstanding_infos: { amount: amountToPay },
        type: 'DECREMENT',
        entity_name: 'PURCHASE',
        entity_id: purchaseId,
        invoice_no: invoiceNo,
        payment_method: clearPaymentMethod,
        notes: notesStr,
        cleared_amount: amountToPay,
        outstanding_amount: Math.max(0, balance - amountToPay)
      });
      
      showToast("Payment applied successfully", "success");
      setShowClearModal(false);

      refreshSupplierData();

      if (activeTab === 1) {
        getData(`${ENDPOINTS.PURCHASES}/by/supplier/${SHOP_ID}/${id}`, { exclude_cancel: "true", exclude_draft: "true" }).then((r: any) => {
           setPurchases(r?.data ? (Array.isArray(r.data) ? r.data : [r.data]) : []);
        });
      } else if (activeTab === 2) {
        supplierApi.getClearedHistory(SHOP_ID, id, { exclude_cancel: false }).then((res: any) => {
          let historyList = res?.data ? (Array.isArray(res.data) ? res.data : [res.data]) : [];
          if (res?.data?.datas) historyList = res.data.datas;
          setClearedHistory(historyList);
        });
      }

    } catch (e: any) {
      const errMsg = e?.response?.data?.detail?.description || e?.response?.data?.detail?.msg || e?.message || "Failed to apply payment";
      showToast(errMsg, "error");
    } finally {
      setClearSaving(false);
    }
  };

  const handleSaveOutstanding = async () => {
    if (!id || !outstandingAmount) return;
    setOutstandingSaving(true);
    try {
      await supplierApi.updateOutstanding({
        id,
        shop_id: SHOP_ID,
        outstanding_infos: { amount: Number(outstandingAmount) },
        type: outstandingType
      });
      showToast('Outstanding amount updated', 'success');
      setShowOutstandingModal(false);
      refreshSupplierData();
    } catch {
      showToast('Failed to update outstanding amount', 'error');
    } finally {
      setOutstandingSaving(false);
      setOutstandingAmount('');
    }
  };

  useEffect(() => {
    setBottomActions(
      <div className="flex items-center justify-end w-full animate-in fade-in slide-in-from-right-4 duration-300 gap-2">
        <button 
          onClick={() => {
            setShowClearModal(true);
            fetchOutstandingPurchases();
            setSelectedPurchase(null);
            setClearAmount('');
            setClearPaymentMethod('CASH');
            setClearNotes('');
            setClearSearch('');
          }}
          className="px-6 h-8 border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg text-xs font-bold transition-colors shadow-sm"
        >
          Record payment
        </button>
        <button 
          type="button"
          onClick={() => navigate("/supplier")}
          className="px-6 h-8 rounded-lg border border-slate-200 bg-white text-slate-700 font-bold text-xs hover:bg-slate-50 transition-all flex items-center shadow-sm"
        >
          Clear
        </button>
      </div>
    );
    return () => setBottomActions(null);
  }, [setBottomActions, navigate, fetchOutstandingPurchases]);

  const refreshSupplierData = useCallback(async () => {
    if (!id) return;
    try {
      const [res, analyticsRes] = await Promise.all([
        getData(`${ENDPOINTS.SUPPLIERS}/by/${SHOP_ID}/${id}`),
        getData(`${ENDPOINTS.ANALYTICS_SUPPLIER}/${id}`, { shop_id: SHOP_ID })
      ]);
      if (res) {
        let suppData = res.data;
        if (suppData?.datas && Array.isArray(suppData.datas)) suppData = suppData.datas[0];
        setSupplier(Array.isArray(suppData) ? suppData[0] : suppData);
      }
      if (analyticsRes) {
        setAnalyticsStats(analyticsRes.data ?? analyticsRes);
      }
    } catch {
    } finally {
      setRecordLoading(false);
    }
  }, [id, getData]);

  useEffect(() => {
    if (!id) return;
    setRecordLoading(true);
    refreshSupplierData();
  }, [id, refreshSupplierData]);

  useEffect(() => {
    if (!id || (activeTab !== 1 && activeTab !== 2)) return;
    setPurLoading(true);
    getData(`${ENDPOINTS.PURCHASES}/by/supplier/${SHOP_ID}/${id}`, { exclude_cancel: "true", exclude_draft: "true" }).then((res: any) => {
      setPurchases(res?.data ? (Array.isArray(res.data) ? res.data : [res.data]) : []);
      setPurLoading(false);
    }).catch(() => setPurLoading(false));
  }, [activeTab, id, getData]);

  useEffect(() => {
    if (!id || activeTab !== 2) return;
    setHistoryLoading(true);
    getData(`${ENDPOINTS.PURCHASES}/by/supplier/${SHOP_ID}/${id}`, { exclude_cancel: "true", exclude_draft: "true" })
      .then((r: any) => {
        setPurchases(r?.data ? (Array.isArray(r.data) ? r.data : [r.data]) : []);
      })
      .catch(() => {});
    supplierApi.getClearedHistory(SHOP_ID, id, { exclude_cancel: false })
      .then((res: any) => {
        let historyList = res?.data ? (Array.isArray(res.data) ? res.data : [res.data]) : [];
        if (res?.data?.datas) historyList = res.data.datas;
        setClearedHistory(historyList);
        setHistoryLoading(false);
      })
      .catch(() => {
        showToast("Failed to fetch cleared history", "error");
        setHistoryLoading(false);
      });
  }, [activeTab, id, showToast, getData]);

  // Load custom field definitions + values when supplier is loaded (embedded in General Info sidebar)
  useEffect(() => {
    if (!id || !supplier) return;
    setCfLoading(true);
    Promise.all([
      supplierCustomFieldsApi.getAllFields(SHOP_ID),
      supplierCustomFieldsApi.getValuesBySupplier(SHOP_ID, id)
    ]).then(([defs, vals]) => {
      setCustomFieldDefs(defs);
      setCustomFieldValues(vals);
    }).finally(() => setCfLoading(false));
  }, [id, supplier]);

  const handleSaveCustomField = async (fieldId: string) => {
    if (!id) return;
    setCfSaving(true);
    try {
      await supplierCustomFieldsApi.upsertValue({
        shop_id: SHOP_ID,
        supplier_id: id,
        value_infos: [{
          field_id: fieldId,
          value: editingValue,
        }],
      });
      setCustomFieldValues((prev: any[]) => {
        const existing = prev.findIndex((v: any) => v.field_id === fieldId);
        if (existing >= 0) {
          const updated = [...prev];
          updated[existing] = { ...updated[existing], value: editingValue };
          return updated;
        }
        return [...prev, { shop_id: SHOP_ID, supplier_id: id, field_id: fieldId, value: editingValue }];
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
    if (!id) return;
    setDeleting(true);
    try {
      await supplierApi.deleteSupplier(SHOP_ID, id);
      showToast("Supplier deleted successfully", "success");
      navigate("/supplier/all");
    } catch (e: any) {
      showToast(e?.message || "Failed to delete supplier", "error");
    } finally {
      setDeleting(false);
      setShowDeleteModal(false);
    }
  }

  if (recordLoading) return <SkeletonLoader variant="detail" />;
  if (!supplier) return (
    <div className="text-center py-20 space-y-4">
      <p className="text-slate-500">Supplier not found.</p>
      <div className="flex justify-center max-w-sm mx-auto"><SupplierSearch /></div>
    </div>
  );

  const datas = supplier.datas ?? {};
  const additionalInfos = (supplier as any).additional_infos ?? datas;
  const contact = supplier.contact_info ?? {};
  const bizContact = (supplier as any).contact_infos ?? supplier;
  const personContact = (supplier as any).contact_person_infos ?? contact;
  const loc = (supplier as any).location_infos ?? datas.address ?? {};
  
  const name = String(supplier.name || additionalInfos.supplier_name || "Unknown Supplier");
  const initials = name.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2);

  const supplierEmail = bizContact.email || supplier.email || "No email";
  const supplierPhone = bizContact.mobile_number || supplier.mobile_number || "No phone";
  const supplierType = additionalInfos.type || contact.type || "Vendor";
  const currentOutstandingVal = getSupplierOutstanding(supplier, analyticsStats);

  return (
    <div className="flex-1 flex flex-col min-h-0 h-full bg-slate-50/50 font-sans overflow-hidden relative">
      
      {/* Profile Header Card */}
      <div className="flex-none p-1 pb-0 animate-in fade-in duration-500">
        <ProfileHeaderCard
          name={name}
          initials={initials}
          subText={`Supplier ID: ${supplier.ui_id || supplier.id?.slice(0, 8).toUpperCase()}`}
          badges={[
            { text: String(supplierType), variant: "primary" }
          ]}
          infoItems={[
            { icon: Mail, text: String(supplierEmail) },
            { icon: Phone, text: String(supplierPhone) }
          ]}
          actions={
            <div className="flex items-center gap-2">
              <button
                onClick={() => navigate(`/supplier/${id}/edit`)}
                className="w-10 h-10 flex items-center justify-center bg-white border border-slate-200 text-slate-400 hover:text-blue-600 rounded-lg transition-all shadow-sm active:scale-95"
                title="Edit Supplier"
              >
                <Pencil size={18} />
              </button>
              <button
                onClick={() => setShowDeleteModal(true)}
                className="w-10 h-10 flex items-center justify-center bg-white border border-slate-200 text-slate-300 rounded-lg hover:text-rose-600 transition-all shadow-sm active:scale-95"
                title="Delete Supplier"
              >
                <Trash2 size={18} />
              </button>
            </div>
          }
        />
      </div>

      {/* Tabs Navigation (pinned) */}
      <div className="flex-none px-1 py-2">
        <div className="flex gap-0.5 bg-white p-1 rounded-lg border border-slate-200 w-fit">
          {TABS.map((tab, i) => (
            <button
              key={tab}
              onClick={() => setActiveTab(i)}
              className={`px-4 py-1.5 text-[11px] font-bold rounded-lg transition-all ${
                activeTab === i
                  ? "bg-blue-600 text-white shadow-md shadow-blue-100"
                  : "text-slate-500 hover:bg-slate-50 hover:text-slate-700"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Panels */}
      <div className={`flex-1 min-h-0 ${activeTab === 2 ? "flex flex-col overflow-hidden" : "overflow-y-auto custom-scrollbar"} px-1 pb-6`}>
        <div className={`animate-in fade-in slide-in-from-bottom-4 duration-500 ${activeTab === 2 ? "flex flex-col flex-1 min-h-0 h-full" : ""}`}>
          {activeTab === 0 && (
            <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
              <div className="xl:col-span-3 space-y-4">
                <SectionCard title="Supplier Profile Information" className="p-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-y-6 gap-x-8">
                    <DetailItem
                      icon={Store} label="Business Name" value={name}
                      onClick={() => setViewValue({ label: "Business Name", value: name })}
                    />
                    <DetailItem
                      icon={User} label="Contact Person Name" value={String(personContact.name || "—")}
                      onClick={() => setViewValue({ label: "Contact Person Name", value: String(personContact.name || "—") })}
                    />
                    <DetailItem
                      icon={Mail} label="Contact Person Email" value={String(personContact.email || "—")}
                      onClick={() => setViewValue({ label: "Contact Person Email", value: String(personContact.email || "—") })}
                    />
                    <DetailItem
                      icon={Phone} label="Contact Person Mobile No." value={String(personContact.mobile_number || "—")}
                      onClick={() => setViewValue({ label: "Contact Person Mobile No.", value: String(personContact.mobile_number || "—") })}
                    />
                    <DetailItem
                      icon={Mail} label="Supplier Email" value={String(supplierEmail === "No email" ? "—" : supplierEmail)}
                      onClick={() => setViewValue({ label: "Supplier Email", value: String(supplierEmail) })}
                    />
                    <DetailItem
                      icon={Phone} label="Supplier Mobile No." value={String(supplierPhone === "No phone" ? "—" : supplierPhone)}
                      onClick={() => setViewValue({ label: "Supplier Mobile No.", value: String(supplierPhone) })}
                    />
                    <DetailItem
                      icon={MapPin} label="City" value={String(loc.city || additionalInfos.city || "—")}
                      onClick={() => setViewValue({ label: "City", value: String(loc.city || additionalInfos.city || "—") })}
                    />
                    <DetailItem
                      icon={MapPin} label="State" value={String(loc.state || "—")}
                      onClick={() => setViewValue({ label: "State", value: String(loc.state || "—") })}
                    />
                    <DetailItem
                      icon={MapPin} label="Country" value={String(loc.country || "—")}
                      onClick={() => setViewValue({ label: "Country", value: String(loc.country || "—") })}
                    />
                    <DetailItem
                      icon={MapPin} label="Zip Code" value={String(loc.zipcode || "—")}
                      onClick={() => setViewValue({ label: "Zip Code", value: String(loc.zipcode || "—") })}
                    />
                    <DetailItem
                      icon={AlertCircle} label="Outstanding Balance" value={`₹${currentOutstandingVal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                    />

                    {/* Dynamically render all other fields from additionalInfos */}
                    {Object.entries(additionalInfos).map(([key, val]) => {
                      if (["internal_notes", "supplier_name", "address", "city", "type"].includes(key)) return null;
                      const label = key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                      return (
                        <DetailItem
                          key={key} icon={Database} label={label} value={String(val ?? "—")}
                          onClick={() => setViewValue({ label, value: String(val ?? "—") })}
                        />
                      );
                    })}
                  </div>
                </SectionCard>

                <SectionCard title="Business Address">
                  <div className="space-y-4">
                    <p className="text-[10px] font-bold text-slate-400   text-xs font-semibold">Street Address</p>
                    <p className="text-sm font-semibold text-slate-700 leading-relaxed bg-slate-50 p-4 rounded-lg border border-slate-100">
                      {String(loc.full_address || "No specific address provided.")}
                    </p>
                  </div>
                </SectionCard>
              </div>

              <div className="space-y-5">
                <SectionCard title="Business Identity">
                  <div className="space-y-3">
                    <InfoRow label="Business Type" value={<AntBadge variant="lb-brand" type="pill">{String(supplierType)}</AntBadge>} />
                    <InfoRow label="GST Number" value={<span className="text-[12px] font-bold text-slate-700 font-mono">{String(supplier.gst_no || "—")}</span>} />
                    <InfoRow
                      label="Outstanding Balance"
                      value={
                        <span className={`text-[12px] font-bold px-2 py-0.5 rounded-md ${currentOutstandingVal > 0 ? 'text-rose-600 bg-rose-50' : 'text-slate-600 bg-slate-50'}`}>
                          ₹{currentOutstandingVal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      }
                    />
                  </div>
                </SectionCard>

                {/* Custom Fields — separate card below Business Identity */}
                {(cfLoading || customFieldDefs.length > 0) && (
                  <SectionCard className="rounded-lg border-slate-200 shadow-sm p-4">
                    <div className="flex items-center gap-2 mb-4">
                      <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shadow-lg shadow-indigo-100">
                        <Layers size={16} />
                      </div>
                      <h2 className="text-[10px] font-black text-slate-800 tracking-[0.15em]">Additional Information</h2>
                    </div>
                    {cfLoading ? (
                      <div className="py-4 flex justify-center"><Loader /></div>
                    ) : (
                      <div className="space-y-2">
                        {customFieldDefs.map((field) => {
                          const currentVal = customFieldValues.find((v) => v.field_id === field.id);
                          const isEditing = editingFieldId === field.id;
                          return (
                            <div key={field.id} className={`group relative p-3 rounded-lg border transition-all ${
                              isEditing ? 'border-indigo-200 bg-indigo-50/40' : 'border-slate-100 bg-slate-50 hover:border-indigo-100'
                            }`}>
                              <p className="text-[9px] font-black text-slate-400 uppercase tracking-wider mb-0.5">
                                {field.label_name}{field.required && <span className="text-rose-400 ml-0.5">*</span>}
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
                                      className="flex-1 h-7 px-2 text-xs font-semibold bg-white border border-indigo-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-200"
                                    />
                                  )}
                                  <button onClick={() => handleSaveCustomField(field.id)} disabled={cfSaving}
                                    className="w-6 h-6 flex items-center justify-center bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-all active:scale-90 disabled:opacity-60">
                                    {cfSaving ? <span className="w-2.5 h-2.5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <Check size={11} />}
                                  </button>
                                  <button onClick={() => { setEditingFieldId(null); setEditingValue(''); }}
                                    className="w-6 h-6 flex items-center justify-center bg-slate-100 text-slate-500 rounded-lg hover:bg-slate-200 transition-all active:scale-90">
                                    <XIcon size={11} />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between cursor-pointer"
                                  onClick={() => { setEditingFieldId(field.id); setEditingValue(currentVal?.value ?? ((field.type?.toLowerCase() === 'boolean' || field.type?.toLowerCase() === 'bool' || field.type?.toLowerCase() === 'checkbox' || isBoolTrue(currentVal?.value) || isBoolFalse(currentVal?.value)) ? 'false' : '')); }}>
                                  <p className="text-xs font-bold text-slate-700 truncate">
                                    {(field.type?.toLowerCase() === 'boolean' || field.type?.toLowerCase() === 'bool' || field.type?.toLowerCase() === 'checkbox' || isBoolTrue(currentVal?.value) || isBoolFalse(currentVal?.value)) ? (
                                      isBoolTrue(currentVal?.value) ? (
                                        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">Yes</span>
                                      ) : (
                                        <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-slate-100 text-slate-500 border border-slate-200">No</span>
                                      )
                                    ) : (
                                      currentVal?.value || <span className="text-slate-300 font-medium italic">Click to set</span>
                                    )}
                                  </p>
                                  <Pencil size={10} className="text-slate-300 group-hover:text-indigo-400 transition-colors ml-2 shrink-0" />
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
            </div>
          )}

          {activeTab === 1 && (() => {
            const rows: any[] = [];
            purchases.forEach((p: any) => {
              const d = p.datas ?? {};
              const pd = d.purchaseDetails ?? {};
              const payment = d.payment ?? {};
              const charges = p.additional_charges ?? {};
              
              const productsList: any[] = [];
              (p.items ?? p.products ?? []).forEach((prod: any) => {
                const isNewItemFormat = prod.stocks_infos !== undefined;
                const baseProd = {
                  productName: prod.name || 'Unknown Product',
                  stocksBefore: isNewItemFormat ? (prod.stocks_infos?.stocks_before ?? null) : (prod.stocks_before ?? null),
                  receivedStocks: isNewItemFormat ? (prod.stocks_infos?.stocks ?? 0) : (prod.stocks_added ?? prod.received_stocks ?? prod.stocks ?? 0),
                  buy_price: prod.buy_price,
                  sell_price: prod.sell_price,
                };

                const v = isNewItemFormat ? prod.variant_infos : prod.variant;
                const b = isNewItemFormat ? prod.batch_infos : prod.batch;
                const s_list = isNewItemFormat ? prod.serial_numbers : (prod.serial_info?.serial_numbers || []);

                productsList.push({
                  ...baseProd,
                  variant: v?.variant_name || v?.name || null,
                  batch: b?.batch_name || b?.name || null,
                  serials: s_list || [],
                  variant_details: v || null,
                  batch_details: b || null,
                  serial_info: s_list || null
                });
              });

              if (productsList.length > 0) {
                const firstItem = productsList[0];
                const itemsList = p.items ?? p.products ?? [];
                const itemsTotal = itemsList.length > 0
                  ? itemsList.reduce((s: number, it: any) => s + Number(it.total_amount || 0), 0)
                  : 0;

                const baseCost = Number(p.total_cost ?? p.item_infos?.total_pur_cost ?? pd.totalAmount ?? 0);
                const gstAmt = Number(p.item_infos?.total_gst_amount ?? pd.gstAmount ?? pd.taxAmount ?? p.tax_amount ?? charges.gst_amount ?? p.charges_infos?.gst_amount ?? 0);
                const delCharge = Number(p.transport_charge ?? p.charges_infos?.transport_charge ?? charges.delivery_charge ?? 0);
                const othCharge = Number(p.other_charges ?? p.charges_infos?.other_charge ?? charges.other_charge ?? 0);
                const computedSum = baseCost + gstAmt + delCharge + othCharge;

                const paidAmt = Number(p.paid_amount ?? p.payment_infos?.[0]?.amount ?? payment.amountPaid ?? 0);
                const hasExplicitOutstanding = (p.outstanding_amount !== undefined && p.outstanding_amount !== null) || (p.outstanding !== undefined && p.outstanding !== null);
                const hasExplicitPaid = (p.paid_amount !== undefined && p.paid_amount !== null) || (Array.isArray(p.payment_infos) && p.payment_infos.length > 0) || (payment.amountPaid !== undefined && payment.amountPaid !== null);
                const paidPlusOutstanding = (hasExplicitOutstanding && hasExplicitPaid)
                  ? (Number(p.outstanding_amount ?? p.outstanding ?? 0) + paidAmt)
                  : 0;

                const rawTotal = Number(
                  p.total_amount ??
                  p.grand_total ??
                  p.calculation_infos?.total ??
                  p.item_infos?.total_amounts ??
                  (itemsTotal > 0 ? itemsTotal : 0)
                );

                const fullGrandTotal = rawTotal > 0
                  ? rawTotal
                  : (paidPlusOutstanding > 0
                      ? paidPlusOutstanding
                      : (computedSum > 0 ? computedSum : rawTotal));

                const outstandingAmt = p.outstanding_amount ?? p.outstanding ?? Math.max(0, fullGrandTotal - paidAmt);

                rows.push({
                  purchaseId: p.id || p.purchase_id,
                  type: p.type,
                  productName: firstItem.productName,
                  stocksBefore: firstItem.stocksBefore,
                  receivedStocks: firstItem.receivedStocks,
                  buy_price: firstItem.buy_price,
                  sell_price: firstItem.sell_price,
                  variant: firstItem.variant,
                  batch: firstItem.batch,
                  serials: firstItem.serials,
                  variant_details: firstItem.variant_details,
                  batch_details: firstItem.batch_details,
                  serial_info: firstItem.serial_info,
                  invoiceNo: p.invoice_no || pd.invoiceNo || '—',
                  referenceNo: pd.referenceNo || p.notes || '—',
                  purchaseDate: p.purchase_date || pd.date || p.created_at,
                  paymentMethod: p.payment_infos?.[0]?.method ?? ((p.payment_status && p.payment_status.toLowerCase() === "outstanding") ? "Outstanding" : (payment.method || p.payment_status || '—')),
                  paymentStatus: p.payment_status || pd.payment_status || pd.paymentStatus || p.datas?.payment_status,
                  amountPaid: paidAmt,
                  outstandingAmount: outstandingAmt,
                  grandTotal: fullGrandTotal,
                  totalAmount: fullGrandTotal,
                  totalCost: fullGrandTotal,
                  baseCost: baseCost,
                  gstAmount: gstAmt,
                  deliveryCharge: delCharge,
                  otherCharge: othCharge,
                  uiId: p.ui_id || d.ui_id || (p.purchase_id ? p.purchase_id.split('-')[0].toUpperCase() : p.id?.slice(-6)),
                  storageLocation: d.storage_location || p.storage_location || '—',
                  version: p.version || d?.version || p.datas?.version || "v1",
                  returns: p.returns || d?.returns || p.purchase_returns || d?.purchase_returns || [],
                  refundAmount: Number(p.refund_amount || d?.refund_amount || (p as any).return?.refund_amount || 0),
                  productsList: productsList
                });
              }
            });

            return (
              <SupplierPurchasesTable
                rows={rows}
                loading={purLoading}
                onNavigateToPurchase={(purchaseId) => navigate(`/purchase/detail/${purchaseId}`)}
              />
            );
          })()}
        </div>

          {activeTab === 2 && (() => {
            const getReturnTypeLabel = (h: any) => {
              const rawMethod = String(h.payment_method || h.method || "").toUpperCase().trim();
              if (rawMethod === 'ADJUSTED') {
                return "ADJUSTED";
              }
              if (rawMethod.includes('REFUND')) {
                return rawMethod.replace(/_/g, ' ');
              }
              if (['CASH', 'UPI', 'BANK', 'CHEQUE', 'CARD'].includes(rawMethod)) {
                return `${rawMethod} REFUND`;
              }
              if (rawMethod === 'REFUNDED') {
                return "REFUNDED";
              }

              const invKey = String(h.invoice_no || h.reference_no || h.ref_no || h.entity_id || "").toLowerCase().trim();
              const matchedPurchase = purchases.find((p: any) => {
                const pId = String(p.id || p.purchase_id || "").toLowerCase().trim();
                const pInv = String(p.invoice_no || "").toLowerCase().trim();
                const pUi = String(p.ui_id || "").toLowerCase().trim();
                return (pId && (pId === invKey || pId === String(h.entity_id || "").toLowerCase().trim())) ||
                       (pInv && (pInv === invKey)) ||
                       (pUi && (pUi === invKey));
              });

              const supplierHasOutstanding = (currentOutstandingVal > 0);
              const purchaseCurrentOutstanding = Number(matchedPurchase?.outstanding_amount ?? matchedPurchase?.outstanding ?? 0);
              
              const returnList = matchedPurchase?.returns || matchedPurchase?.purchase_returns || [];
              const matchedReturn = returnList.find((r: any) => 
                (r.id && (r.id === h.entity_id || r.id === h.id)) ||
                (r.ui_id && r.ui_id === h.entity_id)
              );
              const adjustedInReturn = Number(matchedReturn?.payment_infos?.adjusted_against_outstanding ?? 0);
              const cashRefundInReturn = Number(matchedReturn?.payment_infos?.cash_refund ?? 0);

              const purTotalCost = Number(matchedPurchase?.total_cost ?? matchedPurchase?.item_infos?.total_pur_cost ?? 0);
              const purPaidAmount = Number(matchedPurchase?.paid_amount ?? matchedPurchase?.payment_infos?.[0]?.amount ?? 0);

              const purchaseHasOutstanding = 
                Number(h.outstanding_amount ?? 0) > 0 ||
                purchaseCurrentOutstanding > 0 ||
                adjustedInReturn > 0 ||
                (matchedPurchase ? (purPaidAmount < purTotalCost) : false);

              const isExplicitCashRefund = (cashRefundInReturn > 0 && adjustedInReturn === 0 && !supplierHasOutstanding);

              const shouldShowAdjusted = (supplierHasOutstanding || purchaseHasOutstanding) && !isExplicitCashRefund;
              return shouldShowAdjusted ? "ADJUSTED" : "RETURN REFUND";
            };

            const parseAdjustmentFromNotes = (notes: string): number => {
              if (!notes) return 0;
              const match = notes.match(
                /(?:payment reduced by|reduced by|cost increased by|cost reduced by|increased by|correction of|cleared of|payment of|refund amount:\s*|outstanding(?: of| cleared| reduced by)?\s*:?)\s*(?:₹|INR)?\s*([0-9]+(?:\.[0-9]+)?)/i
              );
              return match && match[1] ? parseFloat(match[1]) || 0 : 0;
            };

            const getLedgerEntryMeta = (h: any) => {
              const notesStr = String(h.notes || "");
              const notesLower = notesStr.toLowerCase();
              const entityLower = String(h.entity_name || "").toLowerCase();
              const typeUpper = String(h.type || "").toUpperCase().trim();
              const methodUpper = String(h.payment_method || h.method || "").toUpperCase().trim();

              const isCancelled =
                typeUpper === "CANCELLED" ||
                typeUpper === "CANCELED" ||
                methodUpper === "CANCELLED" ||
                methodUpper === "CANCELED" ||
                notesLower.includes("cancelled purchase") ||
                notesLower.includes("canceled purchase") ||
                notesLower.includes("cancel purchase");

              const isPurchaseReturn =
                !isCancelled &&
                (typeUpper === "PURCHASE_RETURN" ||
                  typeUpper === "REFUND" ||
                  typeUpper === "REFUNDED" ||
                  entityLower.includes("return") ||
                  entityLower.includes("refund") ||
                  notesLower.includes("purchase return") ||
                  notesLower.includes("refund") ||
                  methodUpper.includes("RETURN") ||
                  methodUpper.includes("REFUND") ||
                  methodUpper === "ADJUSTED");

              const isPaymentReduced =
                !isCancelled &&
                !isPurchaseReturn &&
                (notesLower.includes("payment reduced") || notesLower.includes("reduced by"));

              const isExplicitIncreaseNote =
                isPaymentReduced ||
                notesLower.includes("cost increased") ||
                notesLower.includes("increased by");

              const isInitialCreated =
                !isCancelled &&
                !isPurchaseReturn &&
                !isExplicitIncreaseNote &&
                (notesLower.includes("created") || notesLower.includes("initial"));

              const isOutstandingIncrease =
                !isCancelled &&
                !isPurchaseReturn &&
                (isPaymentReduced || isExplicitIncreaseNote || (typeUpper === "INCREMENT" && !isInitialCreated));

              const rawCleared = Number(h.cleared_amount ?? h.amount ?? 0);
              const rawAdjustment =
                h.adjustment_amount !== undefined &&
                h.adjustment_amount !== null &&
                h.adjustment_amount !== "" &&
                !Number.isNaN(Number(h.adjustment_amount))
                  ? Math.abs(Number(h.adjustment_amount))
                  : null;

              let displayAmount = Number.isNaN(rawCleared) ? 0 : rawCleared;
              if (displayAmount === 0) {
                if (isPurchaseReturn) {
                  displayAmount = rawAdjustment && rawAdjustment > 0 ? rawAdjustment : parseAdjustmentFromNotes(notesStr);
                } else if (isOutstandingIncrease || isCancelled) {
                  displayAmount = rawAdjustment !== null ? rawAdjustment : parseAdjustmentFromNotes(notesStr);
                }
              }

              return {
                notesStr,
                isCancelled,
                isPurchaseReturn,
                isPaymentReduced,
                isInitialCreated,
                isOutstandingIncrease,
                displayAmount,
              };
            };

            const entryBalanceMap = (() => {
              const sorted = [...clearedHistory].sort((a, b) => {
                const tA = new Date(a.created_at || a.date || 0).getTime();
                const tB = new Date(b.created_at || b.date || 0).getTime();
                return tA - tB;
              });

              const runningInvBalance = new Map<string, number>();
              const balanceMap = new Map<any, number>();

              sorted.forEach((h) => {
                const invKey = String(h.reference_no || h.invoice_no || h.ref_no || h.entity_id || '').trim().toLowerCase();
                const meta = getLedgerEntryMeta(h);

                const hasAuthoritativeOutstanding =
                  h.outstanding_amount !== undefined &&
                  h.outstanding_amount !== null &&
                  h.outstanding_amount !== '' &&
                  !Number.isNaN(Number(h.outstanding_amount));

                let rowInvOutstanding = 0;
                if (hasAuthoritativeOutstanding) {
                  // Backend h.outstanding_amount is already the post-transaction remaining balance of that invoice
                  rowInvOutstanding = Number(h.outstanding_amount);
                  if (invKey) {
                    runningInvBalance.set(invKey, rowInvOutstanding);
                  }
                } else if (invKey) {
                  const prev = runningInvBalance.get(invKey) ?? 0;
                  if (meta.isInitialCreated) {
                    rowInvOutstanding = prev;
                  } else if (meta.isOutstandingIncrease) {
                    rowInvOutstanding = prev + meta.displayAmount;
                  } else {
                    rowInvOutstanding = Math.max(0, prev - meta.displayAmount);
                  }
                  runningInvBalance.set(invKey, rowInvOutstanding);
                }

                balanceMap.set(h, rowInvOutstanding);
                if (h.id) balanceMap.set(h.id, rowInvOutstanding);
                if (h._id) balanceMap.set(h._id, rowInvOutstanding);
              });

              return balanceMap;
            })();

            const filteredHistory = clearedHistory.filter((h) => {
              if (!ledgerSearch.trim()) return true;
              const q = ledgerSearch.toLowerCase();
              const refOrInvoice = String(h.reference_no || h.invoice_no || h.ref_no || h.entity_id || "").toLowerCase();
              const notes = String(h.notes || "").toLowerCase();
              const method = String(h.payment_method || h.method || "").toLowerCase();
              const amount = String(h.cleared_amount ?? h.amount ?? "").toLowerCase();

              const meta = getLedgerEntryMeta(h);
              const retLabel = meta.isPurchaseReturn ? getReturnTypeLabel(h).toLowerCase() : "";
              const badgeSearchText = meta.isCancelled
                ? "cancelled canceled"
                : meta.isOutstandingIncrease
                ? (meta.isPaymentReduced ? "payment reduced debit" : "debit")
                : retLabel;
              const labelMatches =
                badgeSearchText.includes(q) ||
                (meta.isPurchaseReturn &&
                  (("refunded".includes(q) && retLabel === "refunded") ||
                    ("adjusted".includes(q) && retLabel === "adjusted")));

              return (
                refOrInvoice.includes(q) ||
                notes.includes(q) ||
                method.includes(q) ||
                amount.includes(q) ||
                String(meta.displayAmount).includes(q) ||
                labelMatches
              );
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
                        {historyLoading ? (
                          <tr><td colSpan={6} className="p-8 text-center text-slate-400 text-sm font-semibold">Loading history...</td></tr>
                        ) : filteredHistory.length === 0 ? (
                          <tr><td colSpan={6} className="p-8 text-center text-slate-400 text-sm font-semibold">
                            {ledgerSearch ? `No records found matching "${ledgerSearch}".` : "No cleared records found."}
                          </td></tr>
                        ) : (
                          filteredHistory.map((h, i) => {
                          const {
                            isCancelled,
                            isPurchaseReturn,
                            isPaymentReduced,
                            isOutstandingIncrease,
                            displayAmount,
                          } = getLedgerEntryMeta(h);

                          const returnType = isPurchaseReturn ? getReturnTypeLabel(h) : null;
                          const isAdjusted = returnType === "ADJUSTED";

                          let displayNotes = h.notes || (
                            isCancelled
                              ? 'Cancelled purchase'
                              : isPurchaseReturn
                              ? (isAdjusted ? 'Adjusted against outstanding' : 'Supplier refund')
                              : isOutstandingIncrease
                              ? (isPaymentReduced ? 'Payment reduced' : 'Outstanding debit')
                              : '—'
                          );
                          if (displayNotes) {
                            displayNotes = displayNotes.replace(/([0-9]+\.[0-9]+)/g, (match: string) => {
                              const parsed = parseFloat(match);
                              return isNaN(parsed) ? match : parsed.toFixed(2);
                            });
                          }

                          return (
                            <tr key={h.id || i} className="hover:bg-slate-50/50 transition-colors">
                              <td className="px-4 py-3 text-xs font-bold text-slate-600 whitespace-nowrap">
                                {h.created_at || h.date ? new Date(h.created_at || h.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                              </td>
                              <td className="px-4 py-3 text-xs font-black text-indigo-600 whitespace-nowrap font-mono">
                                {h.reference_no || h.invoice_no || h.ref_no || h.entity_id || "—"}
                              </td>
                              <td className="px-4 py-3 text-sm font-black whitespace-nowrap">
                                <span
                                  className={
                                    isCancelled
                                      ? 'text-slate-600 font-bold'
                                      : isOutstandingIncrease
                                      ? 'text-amber-600 font-bold'
                                      : isPurchaseReturn
                                      ? 'text-emerald-600 font-bold'
                                      : 'text-rose-600 font-bold'
                                  }
                                >
                                  {isPurchaseReturn || isOutstandingIncrease ? '+ ' : ''}₹{displayAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-sm text-slate-700 font-bold whitespace-nowrap">
                                ₹{Number(
                                  (entryBalanceMap.has(h)
                                    ? entryBalanceMap.get(h)
                                    : h.id && entryBalanceMap.has(h.id)
                                    ? entryBalanceMap.get(h.id)
                                    : h.outstanding_amount) ?? 0
                                ).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                {isCancelled ? (
                                  <span className="text-[11px] font-black px-2.5 py-1 rounded-md uppercase tracking-wider flex items-center w-fit bg-slate-100 text-slate-700 border border-slate-200">
                                    Cancelled
                                  </span>
                                ) : isOutstandingIncrease ? (
                                  <span className="text-[11px] font-black px-2.5 py-1 rounded-md uppercase tracking-wider flex items-center w-fit bg-amber-50 text-amber-700 border border-amber-200">
                                    {isPaymentReduced ? "Payment Reduced" : "Debit"}
                                  </span>
                                ) : isPurchaseReturn ? (
                                  <span className={`text-[11px] font-black px-2.5 py-1 rounded-md uppercase tracking-wider flex items-center w-fit ${
                                    isAdjusted ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  }`}>
                                    {returnType}
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-black px-2.5 py-1 rounded-md uppercase tracking-wider flex items-center w-fit bg-rose-50 text-rose-700">
                                    {String(h.payment_method || h.method || "CASH").replace(/_/g, " ").trim() || "CASH"}
                                  </span>
                                )}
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

        {/* Modal: View Full Value */}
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



        {/* Confirm Dialog */}
        <ConfirmDialog
          isOpen={showDeleteModal}
          onClose={() => setShowDeleteModal(false)}
          onConfirm={handleDelete}
          title="Delete Supplier"
          description="Are you sure you want to delete this supplier? This action cannot be undone."
          loading={deleting}
        />

        <Modal show={showOutstandingModal} onClose={() => setShowOutstandingModal(false)} title="Update Outstanding Balance">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Action</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setOutstandingType('INCREMENT')}
                  className={`h-9 text-xs font-bold rounded-lg border transition-all ${outstandingType === 'INCREMENT' ? 'bg-rose-50 border-rose-200 text-rose-600' : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'}`}
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => setOutstandingType('DECREMENT')}
                  className={`h-9 text-xs font-bold rounded-lg border transition-all ${outstandingType === 'DECREMENT' ? 'bg-emerald-50 border-emerald-200 text-emerald-600' : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'}`}
                >
                  Subtract
                </button>
                <button
                  type="button"
                  onClick={() => setOutstandingType('DIRECT')}
                  className={`h-9 text-xs font-bold rounded-lg border transition-all ${outstandingType === 'DIRECT' ? 'bg-blue-50 border-blue-200 text-blue-600' : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'}`}
                >
                  Set Direct
                </button>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Amount (₹)</label>
              <input
                type="number"
                value={outstandingAmount}
                onChange={(e) => setOutstandingAmount(e.target.value)}
                className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all shadow-sm"
                placeholder="0.00"
              />
            </div>
            <div className="pt-4 flex justify-end gap-2 border-t border-slate-200">
              <button
                onClick={() => setShowOutstandingModal(false)}
                className="h-9 px-4 text-xs font-bold text-slate-600 hover:bg-slate-200 bg-slate-100 rounded-lg transition-colors border border-slate-200"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveOutstanding}
                disabled={outstandingSaving || !outstandingAmount || isNaN(Number(outstandingAmount))}
                className="h-9 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-bold rounded-lg transition-all shadow-sm"
              >
                {outstandingSaving ? "Saving..." : "Save Balance"}
              </button>
            </div>
          </div>
        </Modal>

        {/* Record Payment Specific Purchases Modal */}
        <Modal show={showClearModal} onClose={() => setShowClearModal(false)} title="Record Payment">
          <div className="space-y-4">
            {!selectedPurchase ? (
              <>
                <div>
                  <input
                    type="text"
                    value={clearSearch}
                    onChange={e => setClearSearch(e.target.value)}
                    placeholder="Search invoice or ID..."
                    className="w-full h-9 px-3 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all shadow-sm"
                  />
                </div>
                <div className="max-h-[300px] overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                  {clearLoading ? (
                    <div className="p-4 text-center text-xs text-slate-500">Loading purchases...</div>
                  ) : clearPurchases.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">No outstanding purchases found.</div>
                  ) : (
                    clearPurchases.filter(p => {
                      const balance = Number(p.outstanding_amount ?? p.outstanding ?? 0);
                      if (balance <= 0) return false;
                      return (
                        !clearSearch || 
                        (p.invoice_no && p.invoice_no.toLowerCase().includes(clearSearch.toLowerCase())) || 
                        (p.ui_id && p.ui_id.toLowerCase().includes(clearSearch.toLowerCase()))
                      );
                    }).map(p => {
                      const balance = Number(p.outstanding_amount ?? p.outstanding ?? 0);
                      
                      return (
                        <div 
                          key={p.id} 
                          onClick={() => setSelectedPurchase(p)}
                          className="p-3 bg-white border border-slate-200 hover:border-blue-400 rounded-lg cursor-pointer transition-all shadow-sm flex justify-between items-center group"
                        >
                          <div>
                            <p className="text-xs font-bold text-slate-800">{p.invoice_no || p.ui_id || "No Invoice"}</p>
                            <p className="text-[10px] text-slate-500 mt-0.5">{new Date(p.purchase_date || p.created_at).toLocaleDateString()}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-[10px] text-slate-400">Balance</p>
                            <p className="text-sm font-black text-rose-600 group-hover:text-blue-600 transition-colors">₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <div className="space-y-4 animate-in fade-in zoom-in-95 duration-200">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex justify-between items-center">
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Selected Purchase</p>
                    <p className="text-sm font-bold text-slate-800 mt-0.5">{selectedPurchase.invoice_no || selectedPurchase.ui_id}</p>
                  </div>
                  <button onClick={() => { setSelectedPurchase(null); setClearAmount(''); setClearPaymentMethod('CASH'); setClearNotes(''); }} className="text-xs text-blue-600 font-bold hover:underline">Change</button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                    Payment Method
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: 'CASH', label: 'Cash', icon: Banknote, activeClass: 'bg-emerald-50 border-emerald-300 text-emerald-700 ring-2 ring-emerald-500/20' },
                      { id: 'CARD', label: 'Card', icon: CreditCard, activeClass: 'bg-blue-50 border-blue-300 text-blue-700 ring-2 ring-blue-500/20' },
                      { id: 'UPI', label: 'UPI', icon: QrCode, activeClass: 'bg-purple-50 border-purple-300 text-purple-700 ring-2 ring-purple-500/20' },
                      { id: 'BANK', label: 'Bank', icon: Building2, activeClass: 'bg-amber-50 border-amber-300 text-amber-700 ring-2 ring-amber-500/20' }
                    ].map((m) => {
                      const Icon = m.icon;
                      const isActive = clearPaymentMethod === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setClearPaymentMethod(m.id as any)}
                          className={`py-2 px-2 rounded-lg border text-xs font-bold transition-all flex flex-col items-center justify-center gap-1 ${
                            isActive ? m.activeClass : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          <Icon size={16} />
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(() => {
                   const balance = Number(selectedPurchase.outstanding_amount || 0);
                   const amountNum = parseFloat(clearAmount) || 0;
                   const isExceeded = amountNum > balance;

                   return (
                     <div className="space-y-3">
                       <div>
                         <label className="block text-xs font-semibold text-slate-600 mb-1.5 flex justify-between items-end">
                           Payment Amount
                           <span className="text-[10px] font-bold text-rose-600">Max: ₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                         </label>
                         <div className="relative">
                           <span className={`absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold transition-colors ${isExceeded ? 'text-rose-500' : 'text-slate-400'}`}>₹</span>
                           <input
                             type="number"
                             value={clearAmount}
                             onChange={(e) => {
                               let val = e.target.value;
                               if (val === "") {
                                 setClearAmount("");
                                 return;
                               }
                               let num = parseFloat(val);
                               if (isNaN(num) || num < 0) return;
                               if (num > balance) {
                                 num = balance;
                                 val = num.toString();
                               }
                               setClearAmount(val);
                             }}
                             max={balance}
                             className={`w-full h-10 pl-7 pr-3 bg-white border rounded-lg text-sm font-bold focus:outline-none focus:ring-2 transition-all shadow-sm ${
                               isExceeded
                                 ? 'border-rose-400 text-rose-600 focus:ring-rose-400/20'
                                 : 'border-slate-200 text-slate-800 focus:ring-blue-500 focus:border-transparent'
                             }`}
                             placeholder="0.00"
                           />
                         </div>
                         {isExceeded && (
                           <p className="text-[11px] text-rose-500 font-semibold mt-1">
                             Amount cannot exceed purchase outstanding balance of ₹{balance.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                           </p>
                         )}
                       </div>


                       <div>
                         <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                           Notes <span className="text-slate-400 text-[10px] font-normal">(Optional)</span>
                         </label>
                         <textarea
                           value={clearNotes}
                           onChange={(e) => setClearNotes(e.target.value)}
                           rows={2}
                           className="w-full p-2.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all shadow-sm resize-none"
                           placeholder="Add payment notes or remarks..."
                         />
                       </div>
                     </div>
                   );
                })()}

                <div className="pt-4 flex justify-end gap-2 border-t border-slate-200">
                  <button
                    onClick={() => { setSelectedPurchase(null); setClearAmount(''); setClearPaymentMethod('CASH'); setClearNotes(''); }}
                    className="h-9 px-4 text-xs font-bold text-slate-600 hover:bg-slate-200 bg-slate-100 rounded-lg transition-colors border border-slate-200"
                  >
                    Back
                  </button>
                  <button
                    onClick={handleClearOutstandingPayment}
                    disabled={
                      clearSaving ||
                      !clearAmount ||
                      isNaN(Number(clearAmount)) ||
                      Number(clearAmount) <= 0 ||
                      Number(selectedPurchase?.outstanding_amount || 0) <= 0 ||
                      Number(clearAmount) > Number(selectedPurchase?.outstanding_amount || 0)
                    }
                    className="h-9 px-4 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-bold rounded-lg transition-all shadow-sm"
                  >
                    {clearSaving ? "Processing..." : "Submit Payment"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </Modal>
      </div>
    </div>
  );
}


