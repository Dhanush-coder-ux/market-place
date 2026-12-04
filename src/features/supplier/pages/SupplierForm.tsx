import React, { useState, useEffect, useRef } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { 
  Building2, Pencil, Trash2, Info, 
  MapPin, 
  Mail, 
  Phone, 
  Save, 
  FileText,
  User,
  Globe,
  Tag,
  Layers
} from "lucide-react";
import Input from "@/components/ui/Input";
import { Textarea } from "@/components/ui";
import { GradientButton } from "@/components/ui/GradientButton";
import { ReusableSelect } from "@/components/ui/ReusableSelect";
import { useApi } from "@/context/ApiContext";
import { useBusinessApi } from "@/context/BusinessApiContext";
import { ENDPOINTS, SHOP_ID } from "@/services/endpoints";
import { useHeader } from "@/context/HeaderContext";
import { useToast } from "@/context/ToastContext";
import Loader from "@/components/common/Loader";
import type { SupplierCustomFieldDefinition } from "../type";
import { RightSidebarFilter } from "@/components/common/RightSidebarFilter";
import { Switch } from "@/components/ui/switch";
import { Plus } from "lucide-react";
import { NavigationBlocker } from "@/components/common/NavigationBlocker";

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

export interface SupplierData {
  supplier_name: string;
  contact_name: string; 
  contact_email: string;
  contact_mobile: string;
  email: string;          
  phone: string;
  address: string;        
  city: string;
  state: string;
  country: string;
  zipcode: string;
  type: string;
  gst_number: string;
  notes: string;
}

const SupplierForm = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { getData, loading } = useApi();
  const { supplier, supplierCustomFields } = useBusinessApi();
  const { setBottomActions, setBreadcrumbOverride } = useHeader();
  const { showToast } = useToast();

  useEffect(() => {
    return () => {
      if (setBreadcrumbOverride) setBreadcrumbOverride(null);
    };
  }, [setBreadcrumbOverride]);

  const [submitting, setSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [loadingData, setLoadingData] = useState(!!id);

  // ── Custom Fields Form & Sidebar State ──
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldType, setNewFieldType] = useState("text");
  const [newFieldRequired, setNewFieldRequired] = useState(false);
  const [newFieldVisible, setNewFieldVisible] = useState(false);
  const [newFieldHasValues, setNewFieldHasValues] = useState(false);

  const handleOpenCreateCustomField = () => {
    setEditingFieldId(null);
    setNewFieldName("");
    setNewFieldLabel("");
    setNewFieldType("text");
    setNewFieldRequired(false);
    setNewFieldVisible(false);
    setNewFieldHasValues(false);
    setIsSidebarOpen(true);
  };

  const handleOpenEditCustomField = (field: any) => {
    setEditingFieldId(field.id);
    setNewFieldName(field.field_name || "");
    setNewFieldLabel(field.label_name || "");
    setNewFieldType(field.type || "text");
    setNewFieldRequired(!!field.required);
    setNewFieldVisible(!!field.visible_online);
    setNewFieldHasValues(!!field.has_values);
    setIsSidebarOpen(true);
  };

  const handleDeleteCustomField = async (field: any) => {
    if (field.has_values) {
      showToast(`Cannot delete "${field.label_name}" because it already contains saved values.`, "error");
      return;
    }
    if (!window.confirm(`Are you sure you want to delete custom field "${field.label_name}"?`)) {
      return;
    }
    try {
      await supplierCustomFields.deleteField(SHOP_ID, field.id);
      showToast("Custom field deleted successfully", "success");
      const fields = await supplierCustomFields.getAllFields(SHOP_ID);
      setCustomFieldDefs(fields);
    } catch (err: any) {
      const msg = err?.detail?.description || err?.detail?.msg || err?.message || "Failed to delete custom field";
      showToast(msg, "error");
    }
  };

  const initialFormData: SupplierData = {
    supplier_name: "",
    contact_name: "",
    contact_email: "",
    contact_mobile: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    country: "India",
    zipcode: "",
    type: "Vendor",
    gst_number: "",
    notes: ""
  };

  const [formData, setFormData] = useState<SupplierData>(initialFormData);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // ── Custom Fields State ────────────────────────────────────────────────────
  const [customFieldDefs, setCustomFieldDefs] = useState<SupplierCustomFieldDefinition[]>([]);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});

  // Load custom field definitions for this shop
  useEffect(() => {
    supplierCustomFields.getAllFields(SHOP_ID).then((fields: any[]) => {
      setCustomFieldDefs(fields);
    });
  }, []);

  // Header Actions
  useEffect(() => {
    setBottomActions(
      <div className="flex items-center gap-3 md:animate-in md:fade-in md:slide-in-from-right-4 md:duration-300">
        <GradientButton 
          icon={<Save size={16} />} 
          onClick={handleSubmit} 
          disabled={submitting}
          className="rounded-lg shadow-md text-xs px-8 h-8 flex items-center"
        >
          {submitting ? "..." : (id ? "Save Changes" : "Register Supplier")}
        </GradientButton>
      </div>
    );
    return () => setBottomActions(null);
  }, [setBottomActions, formData, submitting, id, navigate, customFieldDefs, customFieldValues]);

  // Load Data/Draft
  useEffect(() => {
    if (id) {
      const fetchSupplier = async () => {
        const res = await getData(`${ENDPOINTS.SUPPLIERS}/by/${SHOP_ID}/${id}`);
        if (res && res.data) {
          const sup = Array.isArray(res.data) ? res.data[0] : res.data;
          const d = sup.datas || {};
          const contact = sup.contact_info || {};
          const additional = sup.additional_infos || d || {};
          const loc = sup.location_infos || d.address || {};
          const bizContact = sup.contact_infos || sup.contact_info || sup || {};
          const personContact = sup.contact_person_infos || contact || {};

          const rawType = additional.type || bizContact.type || personContact.type || contact.type || sup.type || "";
          let resolvedType = "Vendor";
          if (rawType) {
            const low = String(rawType).trim().toLowerCase();
            if (low === "vendor") resolvedType = "Vendor";
            else if (low === "manufacturer") resolvedType = "Manufacturer";
            else if (low === "distributor") resolvedType = "Distributor";
            else if (low === "service provider" || low === "service_provider" || low === "serviceprovider") resolvedType = "Service Provider";
            else resolvedType = String(rawType).trim();
          }

          setFormData({
            supplier_name: sup.name || d.supplier_name || "",
            contact_name: personContact.name || contact.contact_person || "",
            contact_email: personContact.email || contact.email || "",
            contact_mobile: personContact.mobile_number || contact.mobile_number || "",
            email: bizContact.email || "",
            phone: bizContact.mobile_number || sup.mobile_number || "",
            address: loc.full_address || loc.address || "",
            city: loc.city || additional.city || "",
            state: loc.state || "",
            country: loc.country || "India",
            zipcode: loc.zipcode || "",
            type: resolvedType,
            gst_number: sup.gst_no || "",
            notes: additional.internal_notes || d.internal_notes || ""
          });

          if (sup.ui_id && setBreadcrumbOverride) {
            setBreadcrumbOverride(sup.ui_id);
          }
        }
      };

      const fetchCustomFields = async () => {
        const vals = await supplierCustomFields.getValuesBySupplier(SHOP_ID, id);
        const record: Record<string, string> = {};
        vals.forEach((v: any) => {
          record[v.field_id] = v.value;
        });
        setCustomFieldValues(record);
      };

      Promise.all([fetchSupplier(), fetchCustomFields()]).finally(() => {
        setLoadingData(false);
      });
    } else {
      setLoadingData(false);
      const draftId = searchParams.get("draftId");
      if (draftId) {
        const drafts = JSON.parse(localStorage.getItem("supplier_drafts") || "[]");
        const draft = drafts.find((d: any) => d.id === draftId);
        if (draft) {
          setFormData(draft.data);
          if (draft.customFieldValues) setCustomFieldValues(draft.customFieldValues);
        }
      }
    }
  }, [id, searchParams]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    const finalValue = name.includes("gst") ? value.toUpperCase() : value;
    setFormData((prev) => ({ ...prev, [name]: finalValue }));
    if (errors[name] || ((name === "email" || name === "phone") && (errors.email || errors.phone))) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        if (name === "email" || name === "phone") {
          delete next.email;
          delete next.phone;
        }
        return next;
      });
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSubmittingRef.current) return;

    const supplierName = formData.supplier_name.trim();
    const emailTrimmed = formData.email.trim();
    const phoneTrimmed = formData.phone.trim();
    const contactEmailTrimmed = formData.contact_email.trim();
    const contactMobileTrimmed = formData.contact_mobile.trim();
    const newErrors: Record<string, string> = {};

    if (!supplierName) {
      newErrors.supplier_name = "Supplier name is required";
    }

    if (!emailTrimmed && !phoneTrimmed) {
      newErrors.email = "Provide either an email address or phone number";
      newErrors.phone = "Provide either a phone number or email address";
    } else {
      if (emailTrimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
        newErrors.email = "Enter a valid email address";
      }
      if (phoneTrimmed) {
        const digits = phoneTrimmed.replace(/\D/g, "");
        if (!/^[+\d\s\-()]+$/.test(phoneTrimmed) || digits.length < 10 || digits.length > 15) {
          newErrors.phone = "Enter a valid phone number (at least 10 digits)";
        }
      }
    }

    if (formData.contact_name.trim()) {
      if (contactEmailTrimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmailTrimmed)) {
        newErrors.contact_email = "Enter a valid contact email address";
      }
      if (contactMobileTrimmed) {
        const digits = contactMobileTrimmed.replace(/\D/g, "");
        if (!/^[+\d\s\-()]+$/.test(contactMobileTrimmed) || digits.length < 10 || digits.length > 15) {
          newErrors.contact_mobile = "Enter a valid phone number (at least 10 digits)";
        }
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      const firstErr =
        newErrors.supplier_name ||
        (!emailTrimmed && !phoneTrimmed
          ? "Please provide at least an email address or a phone number"
          : newErrors.email || newErrors.phone || newErrors.contact_email || newErrors.contact_mobile);
      showToast(firstErr, "error");
      return;
    }

    setErrors({});
    isSubmittingRef.current = true;
    setSubmitting(true);
    console.log("Supplier handleSubmit - customFieldValues:", customFieldValues);
    console.log("Supplier handleSubmit - customFieldDefs:", customFieldDefs);
    const payload: any = {
      shop_id: SHOP_ID,
      name: supplierName,
      gst_no: formData.gst_number,
      contact_infos: {
        email: emailTrimmed || undefined,
        mobile_number: phoneTrimmed || undefined,
        type: formData.type,
      },
      location_infos: {
        zipcode: formData.zipcode,
        country: formData.country || "India",
        state: formData.state || "",
        full_address: formData.address,
      },
      ...(formData.contact_name.trim() && {
        contact_person_infos: {
          name: formData.contact_name.trim(),
          email: contactEmailTrimmed || emailTrimmed || undefined,
          mobile_number: contactMobileTrimmed || phoneTrimmed || undefined,
        }
      }),
      additional_infos: {
        internal_notes: formData.notes,
        type: formData.type,
        city: formData.city,
      },
      custom_fields: Object.entries(customFieldValues).reduce((acc, [fieldId, val]) => {
        const fieldDef = customFieldDefs.find(fd => fd.id === fieldId);
        if (fieldDef) {
          acc[fieldDef.field_name] = val;
        }
        return acc;
      }, {} as Record<string, any>)
    };

    if (id) {
      payload.id = id;
    }

    try {
      const res = id 
        ? await supplier.updateSupplier(payload)
        : await supplier.createSupplier(payload);

      if (res) {
        // Upsert custom field values if any are filled
        const supplierId = res?.data?.id || res?.id || id;
        const valuesToSave = Object.entries(customFieldValues)
          .filter(([, v]) => v !== undefined && v !== '')
          .map(([field_id, value]) => ({ field_id, value: String(value) }));

        if (supplierId && valuesToSave.length > 0) {
          await supplierCustomFields.upsertValue({
            shop_id: SHOP_ID,
            supplier_id: supplierId,
            value_infos: valuesToSave,
          });
        }

        showToast(id ? "Supplier updated" : "Supplier registered", "success");
        // Remove draft if it exists
        const draftId = searchParams.get("draftId");
        if (draftId) {
          const drafts = JSON.parse(localStorage.getItem("supplier_drafts") || "[]");
          localStorage.setItem("supplier_drafts", JSON.stringify(drafts.filter((d: any) => d.id !== draftId)));
        }
        navigate("/supplier/all");
      }
    } catch (e: any) {
      showToast(e?.message || "Operation failed", "error");
    } finally {
      isSubmittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSaveCustomField = async () => {
    if (!newFieldLabel.trim()) {
      showToast("Label Name is required", "error");
      return;
    }
    try {
      if (editingFieldId) {
        await supplierCustomFields.updateField({
          shop_id: SHOP_ID,
          field_id: editingFieldId,
          label_name: newFieldLabel.trim(),
          type: newFieldHasValues ? undefined : newFieldType,
          required: newFieldRequired,
          visible_online: newFieldVisible,
        });
        showToast("Custom field updated successfully", "success");
      } else {
        const internalName = newFieldName.trim() || newFieldLabel.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim().replace(/\s+/g, "_");
        await supplierCustomFields.createField({
          shop_id: SHOP_ID,
          field_infos: [{
            field_name: internalName,
            label_name: newFieldLabel.trim(),
            type: newFieldType,
            required: newFieldRequired,
            visible_online: newFieldVisible,
          }]
        });
        showToast("Custom field created successfully", "success");
      }
      const fields = await supplierCustomFields.getAllFields(SHOP_ID);
      setCustomFieldDefs(fields);
      setIsSidebarOpen(false);
    } catch (err: any) {
      const msg = err?.detail?.description || err?.detail?.msg || err?.message || "Failed to save custom field";
      showToast(msg, "error");
    }
  };

  // Load existing custom field values when editing
  useEffect(() => {
    if (id) {
      supplierCustomFields.getValuesBySupplier(SHOP_ID, id).then((vals: any[]) => {
        const map: Record<string, string> = {};
        vals.forEach((v: any) => { map[v.field_id] = v.value; });
        setCustomFieldValues(map);
      });
    }
  }, [id]);

  if (loading && id) return <div className="py-20 text-center"><Loader /></div>;

  return (
    <div className="md:animate-in md:fade-in md:duration-500">
      <NavigationBlocker data={{ formData, customFieldValues }} isLoading={loadingData} isSubmitting={submitting} />
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
        
        {/* Left Column: Main Identity & Contact */}
        <div className="md:col-span-8 space-y-8">
          
          {/* Identity Box */}
          <div className="bg-white rounded-lg border border-slate-200 p-4 sm:p-6 md:p-8 shadow-sm space-y-6 sm:space-y-8 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-blue-50/50 rounded-full -mr-16 -mt-16" />
            <div className="flex items-center gap-3 border-b border-slate-50 pb-6">
              <div className="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center text-blue-600">
                <Building2 size={20} />
              </div>
              <div>
                <h3 className="text-[10px] font-black text-slate-800  ">Business Identity</h3>
                <p className="text-[11px] font-bold text-slate-400">Core registration information</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="md:col-span-2">
                <Input
                  label="Supplier / Business Name"
                  required
                  tooltip="The legal registered name of the supplier business."
                  name="supplier_name"
                  value={formData.supplier_name}
                  onChange={handleChange}
                  error={errors.supplier_name}
                  placeholder="e.g. Acme Manufacturing Ltd"
                  className="h-12  text-slate-700"
                />
              </div>
              <Input
                label="Contact Person Name (optional)"
                tooltip="Name of the primary point of contact at this business. Fill this to unlock contact email & mobile."
                name="contact_name"
                value={formData.contact_name}
                onChange={handleChange}
                placeholder="Full Name (optional)"
                leftIcon={<User size={16} className="text-slate-400" />}
              />
              {/* Show contact email & mobile only when contact name is provided */}
              {formData.contact_name.trim() && (
                <>
                  <Input
                    label="Contact Person Email (optional)"
                    name="contact_email"
                    type="email"
                    value={formData.contact_email}
                    onChange={handleChange}
                    error={errors.contact_email}
                    placeholder="contact@example.com"
                    leftIcon={<Mail size={16} className="text-slate-400" />}
                  />
                  <Input
                    label="Contact Person Mobile (optional)"
                    tooltip="Mobile number of the primary contact person."
                    name="contact_mobile"
                    value={formData.contact_mobile}
                    onChange={handleChange}
                    error={errors.contact_mobile}
                    placeholder="+91 00000 00000"
                    leftIcon={<Phone size={16} className="text-slate-400" />}
                  />
                </>
              )}
              <div className="space-y-1.5">
                <label className="text-[10px] font-black text-slate-400 ml-1">Business Type <span className="normal-case font-normal text-slate-400">(optional)</span></label>
                <ReusableSelect
                  value={formData.type}
                  onValueChange={(val) => setFormData(p => ({ ...p, type: val }))}
                  options={[
                    { label: "Vendor", value: "Vendor" },
                    { label: "Manufacturer", value: "Manufacturer" },
                    { label: "Distributor", value: "Distributor" },
                    { label: "Service Provider", value: "Service Provider" }
                  ]}
                  placeholder="Select Type"
                />
              </div>
            </div>
          </div>

          {/* Contact & Location Box */}
          <div className="bg-white rounded-lg border border-slate-200 p-4 sm:p-6 md:p-8 shadow-sm space-y-6 sm:space-y-8">
            <div className="flex items-center gap-3 border-b border-slate-50 pb-6">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600">
                <Globe size={20} />
              </div>
              <div>
                <h3 className="text-[10px] font-black text-slate-800  ">Reach & Location</h3>
                <p className="text-[11px] font-bold text-slate-400">Communication and physical address</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Input
                label="Email Address"
                required={!formData.phone.trim()}
                tooltip="Provide business email. At least one contact method (Email or Phone) is required."
                name="email"
                type="email"
                value={formData.email}
                onChange={handleChange}
                error={errors.email}
                placeholder="vendor@example.com"
                leftIcon={<Mail size={16} className="text-slate-400" />}
              />
              <Input
                label="Phone Number"
                required={!formData.email.trim()}
                tooltip="Primary business phone number. At least one contact method (Email or Phone) is required."
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                error={errors.phone}
                placeholder="+91 00000 00000"
                leftIcon={<Phone size={16} className="text-slate-400" />}
              />
              <p className="md:col-span-2 text-[11px] text-slate-500 -mt-3">
                Provide at least one contact method — <span className="font-semibold text-slate-700">Email Address</span> or <span className="font-semibold text-slate-700">Phone Number</span>.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 md:col-span-2">
                <Input
                  label="City / Region (optional)"
                  name="city"
                  value={formData.city}
                  onChange={handleChange}
                  placeholder="e.g. Mumbai"
                  leftIcon={<MapPin size={16} className="text-slate-400" />}
                />
                <Input
                  label="State (optional)"
                  name="state"
                  value={formData.state}
                  onChange={handleChange}
                  placeholder="Maharashtra"
                />
                <Input
                  label="Country (optional)"
                  name="country"
                  value={formData.country}
                  onChange={handleChange}
                  placeholder="India"
                />
                <Input
                  label="ZIP Code (optional)"
                  name="zipcode"
                  value={formData.zipcode}
                  onChange={handleChange}
                  placeholder="000 000"
                />
              </div>
              <div className="md:col-span-2">
                <Textarea
                  label="Street Address (optional)"
                  name="address"
                  value={formData.address}
                  onChange={handleChange}
                  rows={3}
                  placeholder="Enter full address details..."
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Tax & Additional Info */}
        <div className="md:col-span-4 space-y-8">
          
          {/* Tax Info Box */}
          <div className="bg-white rounded-lg border border-slate-200 p-4 sm:p-6 md:p-8 shadow-sm space-y-6 sm:space-y-8 relative overflow-hidden">
            <div className="absolute bottom-0 right-0 w-24 h-24 bg-blue-50 rounded-full -mr-8 -mb-8 blur-2xl" />
            <div className="flex items-center gap-3 border-b border-slate-50 pb-6">
              <div className="w-10 h-10 rounded-lg bg-slate-50 flex items-center justify-center text-blue-600">
                <Tag size={20} />
              </div>
              <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">Tax Information</h3>
            </div>

            <div className="space-y-6">
              <Input
                label="GSTIN / Tax ID (optional)"
                tooltip="Goods and Services Tax Identification Number of the supplier."
                name="gst_number"
                value={formData.gst_number}
                onChange={handleChange}
                placeholder="22AAAAA0000A1Z5"
                className="bg-slate-50 border-slate-100 text-slate-800 placeholder:text-slate-300 h-12"
              />
              <div className="p-4 rounded-lg bg-blue-50 border border-blue-100 flex gap-3 items-start">
                <div className="mt-1 w-2 h-2 rounded-full bg-blue-500 md:animate-pulse shrink-0" />
                <p className="text-[10px] font-bold text-blue-600 leading-relaxed  ">
                  Ensure the Tax ID is valid for generating B2B invoices and claiming Input Tax Credit.
                </p>
              </div>
            </div>
          </div>

          {/* Notes Box */}
          <div className="bg-white rounded-lg border border-slate-200 p-4 sm:p-6 md:p-8 shadow-sm space-y-5 sm:space-y-6">
            <div className="flex items-center gap-3 border-b border-slate-50 pb-4">
              <div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-400">
                <FileText size={16} />
              </div>
              <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">Internal Notes <span className="normal-case font-normal text-slate-400">(optional)</span></h3>
            </div>
            <Textarea
              name="notes"
              value={formData.notes}
              onChange={handleChange}
              rows={5}
              placeholder="Additional comments about this partner..."
            />
          </div>
          <div className="bg-white rounded-lg border border-slate-200 p-4 sm:p-6 md:p-8 shadow-sm space-y-5 sm:space-y-6">
            <div className="flex items-center justify-between border-b border-slate-50 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-[#286038]/10 flex items-center justify-center text-[#286038]">
                  <Layers size={16} />
                </div>
                <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">Custom Fields</h3>
              </div>
              <button
                type="button"
                onClick={handleOpenCreateCustomField}
                className="h-8 px-3 rounded-lg border border-[#88B878]/30 text-[#286038] font-bold text-xs bg-[#286038]/10/50 hover:bg-[#286038]/10 transition-all flex items-center gap-1.5"
              >
                <Plus size={14} />
                Create Custom Field
              </button>
            </div>
            {customFieldDefs.length === 0 ? (
              <div className="text-center py-6 text-slate-400 text-xs font-medium">
                No custom fields defined yet. Click "Create Custom Field" to add one.
              </div>
            ) : (
              <div className="space-y-4">
                {customFieldDefs.map((field) => (
                  <div key={field.id} className="space-y-1.5 p-3 rounded-lg bg-slate-50/50 border border-slate-100 hover:border-slate-200 transition-colors">
                    <div className="flex items-center justify-between mb-1">
                      <div className="flex items-center gap-1.5">
                        <label className="text-[10px] font-black text-slate-600 uppercase tracking-wider ml-1">
                          {field.label_name}
                          {field.required && <span className="text-rose-500 ml-0.5">*</span>}
                        </label>
                        {field.has_values && (
                          <span className="text-[9px] font-bold px-1.5 py-0.2 bg-blue-50 text-blue-600 rounded border border-blue-100 leading-none">
                            Has data
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEditCustomField(field)}
                          title="Edit field"
                          className="p-1 text-slate-400 hover:text-[#286038] rounded hover:bg-[#286038]/10 transition-colors"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomField(field)}
                          title={field.has_values ? "Cannot delete: field has saved values" : "Delete field"}
                          className={`p-1 rounded transition-colors ${field.has_values ? "text-slate-300 hover:text-rose-400 hover:bg-rose-50" : "text-slate-400 hover:text-rose-600 hover:bg-rose-50"}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    {field.type === 'boolean' ? (
                      <div className="flex flex-wrap items-center gap-4 sm:gap-8 min-h-10 h-auto py-2 px-4 rounded-lg border border-slate-200 bg-slate-50/30">
                        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            name={`cf_${field.id}_yes`}
                            checked={isBoolTrue(customFieldValues[field.id])}
                            onChange={(e) => {
                              setCustomFieldValues((prev) => ({
                                ...prev,
                                [field.id]: e.target.checked ? 'true' : 'false',
                              }));
                            }}
                            className="w-4 h-4 rounded text-[#286038] accent-[#286038] cursor-pointer"
                          />
                          <span className="text-xs font-semibold text-slate-700">Yes</span>
                        </label>
                        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            name={`cf_${field.id}_no`}
                            checked={isBoolFalse(customFieldValues[field.id]) || (!isBoolTrue(customFieldValues[field.id]) && customFieldValues[field.id] !== undefined)}
                            onChange={(e) => {
                              setCustomFieldValues((prev) => ({
                                ...prev,
                                [field.id]: e.target.checked ? 'false' : 'true',
                              }));
                            }}
                            className="w-4 h-4 rounded text-[#286038] accent-[#286038] cursor-pointer"
                          />
                          <span className="text-xs font-semibold text-slate-700">No</span>
                        </label>
                      </div>
                    ) : (
                      <input
                        type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                        value={customFieldValues[field.id] || ''}
                        onChange={(e) =>
                          setCustomFieldValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                        }
                        placeholder={`Enter ${field.label_name.toLowerCase()}…`}
                        className="w-full h-10 px-3 bg-slate-50 border border-slate-100 rounded-lg text-sm font-semibold text-slate-700 focus:ring-2 focus:ring-[#88B878]/30 focus:outline-none transition-all placeholder:text-slate-300"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

      </div>

      {/* Sidebar Filter for Custom Field Creation */}
      <RightSidebarFilter
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onApply={handleSaveCustomField}
        applyLabel={editingFieldId ? "Update" : "Create"}
        onClear={() => {
          if (!editingFieldId) {
            setNewFieldName("");
            setNewFieldLabel("");
            setNewFieldType("text");
            setNewFieldRequired(false);
            setNewFieldVisible(false);
          }
        }}
        title={editingFieldId ? "Edit Custom Field" : "Create Custom Field"}
      >
        <div className="space-y-5">
          {newFieldHasValues && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2.5 text-amber-800 text-xs font-medium leading-relaxed">
              <Info size={15} className="shrink-0 mt-0.5 text-amber-600" />
              <span>
                <strong>Note:</strong> This field already has saved supplier data. The <strong>Field Type</strong> cannot be changed, but you can update the Display Label and settings.
              </span>
            </div>
          )}
          <Input
            label="Label Name (Display Name)"
            required
            value={newFieldLabel}
            onChange={(e) => {
              const val = e.target.value;
              setNewFieldLabel(val);
              if (!editingFieldId) {
                setNewFieldName(val.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim().replace(/\s+/g, "_"));
              }
            }}
            placeholder="e.g. GST Exemption Category"
          />
          <Input
            label="Field Name (Internal Name)"
            required
            disabled
            value={newFieldName}
            placeholder="Auto-generated from Label Name"
          />
          <div>
            <ReusableSelect
              label="Field Type"
              value={newFieldType}
              disabled={newFieldHasValues}
              onValueChange={(val) => setNewFieldType(val)}
              options={[
                { label: "Text", value: "text" },
                { label: "Number", value: "number" },
                { label: "Date", value: "date" },
                { label: "Yes / No (Boolean)", value: "boolean" },
              ]}
              placeholder="Select Type"
            />
            {newFieldHasValues && (
              <p className="text-[10px] text-slate-400 mt-1 ml-1 font-medium">Type is locked because field has existing data</p>
            )}
          </div>
          <div className="flex items-center justify-between p-4 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-500">Required Field <span className="font-normal text-slate-400 text-[11px]">(optional)</span></span>
            <Switch
              checked={newFieldRequired}
              onCheckedChange={(checked: boolean) => setNewFieldRequired(checked)}
            />
          </div>
          <div className="flex items-center justify-between p-4 rounded-lg bg-slate-50 border border-slate-100">
            <span className="text-xs font-bold text-slate-500">Visible Online <span className="font-normal text-slate-400 text-[11px]">(optional)</span></span>
            <Switch
              checked={newFieldVisible}
              onCheckedChange={(checked: boolean) => setNewFieldVisible(checked)}
            />
          </div>
        </div>
      </RightSidebarFilter>
    </div>
  );
};

export default SupplierForm;

