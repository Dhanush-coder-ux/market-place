import { useState, useEffect } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { 
  Save,
  User,
  Mail,
  Phone,
  MapPin,
  Calendar,
  FileText,
  Tag,
  AlertTriangle,
  ArrowRight
} from "lucide-react";
import Input from "@/components/ui/Input"; 
import { ReusableSelect } from "@/components/ui/ReusableSelect"; 
import { GradientButton } from "@/components/ui/GradientButton";
import { useBusinessApi } from "@/context/BusinessApiContext";
import { SHOP_ID } from "@/services/endpoints";
import { useHeader } from "@/context/HeaderContext";
import { useToast } from "@/context/ToastContext";
import { NavigationBlocker } from "@/components/common/NavigationBlocker";
import { subscriptionApi } from "@/services/api/subscription";
import { employeeApi } from "@/services/api/employee";

const roleOptions = [
  { label: "Super Admin", value: "SUPER_ADMIN" },
  { label: "Admin", value: "ADMIN" },
  { label: "Biller", value: "BILLER" },
];

const EmployeeForm = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { employee } = useBusinessApi();
  const { setActions, setBottomActions, setBreadcrumbOverride } = useHeader();
  const { showToast } = useToast();

  useEffect(() => {
    return () => {
      if (setBreadcrumbOverride) setBreadcrumbOverride(null);
    };
  }, [setBreadcrumbOverride]);

  const [submitting, setSubmitting] = useState(false);
  const [loadingData, setLoadingData] = useState(!!id);
  const [limitStatus, setLimitStatus] = useState<{
    isReached: boolean;
    isExpired: boolean;
    currentCount: number;
    maxCount: number;
  }>({
    isReached: false,
    isExpired: false,
    currentCount: 0,
    maxCount: 2,
  });

  // Check subscription limits on new employee addition
  useEffect(() => {
    if (!id) {
      Promise.all([
        subscriptionApi.getCurrentSubscription(SHOP_ID).catch(() => null),
        employeeApi.getEmployeesByShop(SHOP_ID).catch(() => null),
      ]).then(([subRes, empRes]) => {
        const isExpired = subRes?.status === "expired";
        const maxUsers = subRes?.limits?.max_users || 2;
        
        let empCount = 0;
        if (empRes?.data?.datas && Array.isArray(empRes.data.datas)) {
          empCount = empRes.data.datas.length;
        } else if (empRes?.datas && Array.isArray(empRes.datas)) {
          empCount = empRes.datas.length;
        } else if (Array.isArray(empRes?.data)) {
          empCount = empRes.data.length;
        } else if (Array.isArray(empRes)) {
          empCount = empRes.length;
        }

        const isReached = isExpired || empCount >= maxUsers;
        setLimitStatus({
          isReached,
          isExpired,
          currentCount: empCount,
          maxCount: maxUsers,
        });
      });
    }
  }, [id]);
  
  const initialFormData = {
    name: "",
    email: "",
    role: "ADMIN",
    mobile_number: "",
    address: "",
    zip_code: "",
    joinDate: new Date().toISOString().split('T')[0],
    is_accepted: true,
    salary_range: "",
  };

  const [formData, setFormData] = useState(initialFormData);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Header Actions
  useEffect(() => {
    setActions(null);
  }, [setActions]);

  useEffect(() => {
    const isBlocked = !id && limitStatus.isReached;
    setBottomActions(
      <div className="flex items-center gap-3 animate-in fade-in slide-in-from-right-4 duration-300">
        <GradientButton 
          icon={<Save size={16} />} 
          onClick={handleSubmit} 
          disabled={submitting || isBlocked}
          className="rounded-lg shadow-md text-xs px-8 h-8 flex items-center disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {submitting ? "..." : (id ? "Save Changes" : "Create Member")}
        </GradientButton>
      </div>
    );
    return () => setBottomActions(null);
  }, [setBottomActions, submitting, id, formData, limitStatus]);

  // Load Existing or Draft
  useEffect(() => {
    const draftId = searchParams.get('draftId');
    if (draftId) {
      const drafts = JSON.parse(localStorage.getItem('employee_drafts') || '[]');
      const draft = drafts.find((d: any) => d.id === draftId);
      if (draft) {
        setFormData(draft);
        showToast("Draft loaded successfully", "success");
      }
      setLoadingData(false);
    } else if (id) {
      employee.getEmployeeById(SHOP_ID, id).then(res => {
        if (res?.data) {
          const empData = Array.isArray(res.data) ? res.data[0] : res.data;
          const datas = empData.datas || {};
          const additional = empData.additional_infos || {};
          const addr = datas.address || additional.address || empData.address || {};

          // Format joined_date cleanly for <input type="date"> (must be YYYY-MM-DD)
          // empData.joined_date can be "2026-10-31 00:00:00" or ISO format "2026-10-31T00:00:00"
          const rawJoinDate = empData.joined_date || empData.join_date || empData.joinDate || datas.joined_date || additional.joined_date || "";
          const resolvedJoinDate = rawJoinDate 
            ? String(rawJoinDate).split(/[T ]/)[0] 
            : new Date().toISOString().split('T')[0];

          const resolvedAddress = addr.full_address || addr.address || datas.full_address || additional.full_address || empData.full_address || (typeof empData.address === "string" ? empData.address : "") || "";
          const resolvedZipCode = addr.zip_code || addr.zipcode || datas.zip_code || datas.zipcode || additional.zip_code || additional.zipcode || empData.zip_code || empData.zipcode || "";

          setFormData({
            ...initialFormData,
            name: empData.name || "",
            email: empData.email || "",
            role: empData.role || "ADMIN",
            mobile_number: empData.mobile_number || "",
            joinDate: resolvedJoinDate,
            address: resolvedAddress,
            zip_code: resolvedZipCode,
            salary_range: String(datas.salary_range || additional.salary_range || ""),
          });

          if (empData.ui_id && setBreadcrumbOverride) {
            setBreadcrumbOverride(empData.ui_id);
          }
        }
      }).finally(() => setLoadingData(false));
    } else {
      setLoadingData(false);
    }
  }, [id, employee, searchParams, showToast]);

  const handleSubmit = async (e: any) => {
    if (e) e.preventDefault();
    if (!id && limitStatus.isReached) {
      showToast(
        limitStatus.isExpired 
          ? "Subscription expired. Please renew your plan." 
          : `User limit reached (${limitStatus.currentCount}/${limitStatus.maxCount}). Upgrade plan or add extra users.`, 
        "error"
      );
      return;
    }

    const nameTrimmed = formData.name.trim();
    const emailTrimmed = formData.email.trim();
    const mobileTrimmed = formData.mobile_number.trim();
    const newErrors: Record<string, string> = {};

    if (!nameTrimmed) {
      newErrors.name = "Full name is required";
    }

    if (!emailTrimmed) {
      newErrors.email = "Email address is required";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
      newErrors.email = "Enter a valid email address";
    }

    if (!mobileTrimmed) {
      newErrors.mobile_number = "Mobile number is required";
    } else {
      const digits = mobileTrimmed.replace(/\D/g, "");
      if (!/^[+\d\s\-()]+$/.test(mobileTrimmed) || digits.length < 10 || digits.length > 15) {
        newErrors.mobile_number = "Enter a valid mobile number (at least 10 digits)";
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      const firstErr = newErrors.name || newErrors.email || newErrors.mobile_number;
      showToast(firstErr, "error");
      return;
    }

    setErrors({});
    setSubmitting(true);
    const payload: any = {
      shop_id: SHOP_ID,
      name: nameTrimmed,
      role: formData.role,
      joined_date: formData.joinDate,
      email: emailTrimmed,
      mobile_number: mobileTrimmed,
    };
    
    const nestedData = {
      salary_range: Number(formData.salary_range) || 0,
      address: { 
        full_address: formData.address,
        zip_code: formData.zip_code
      }
    };

    payload.datas = nestedData;
    payload.additional_infos = nestedData;
    if (id) {
      payload.id = id;
    }

    try {
      const res = id 
        ? await employee.updateEmployee(payload)
        : await employee.createEmployee(payload);

      if (res) {
        showToast(`Employee ${id ? 'updated' : 'created'} successfully`, "success");
        // Clear draft if it was one
        const draftIndex = searchParams.get('draft');
        if (draftIndex !== null) {
          const drafts = JSON.parse(localStorage.getItem('employee_drafts') || '[]');
          drafts.splice(parseInt(draftIndex), 1);
          localStorage.setItem('employee_drafts', JSON.stringify(drafts));
        }
        navigate("/employee/all");
      }
    } catch (_err: any) {
      showToast(_err.message || "Failed to save employee", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (errors[name] || ((name === "email" || name === "mobile_number") && (errors.email || errors.mobile_number))) {
      setErrors(prev => {
        const next = { ...prev };
        delete next[name];
        if (name === "email" || name === "mobile_number") {
          delete next.email;
          delete next.mobile_number;
        }
        return next;
      });
    }
  };

  const handleRoleChange = (value: string) => {
    setFormData(prev => ({ ...prev, role: value }));
  };

  return (
    <div className="bg-slate-50/50 font-sans pb-28 md:pb-8">
      <NavigationBlocker data={formData} isLoading={loadingData} isSubmitting={submitting} />
      <div className="mx-auto space-y-4 relative">
        
        {/* LIMIT ALERT BANNER */}
        {!id && limitStatus.isReached && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm animate-in fade-in duration-300">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-red-100 flex items-center justify-center text-red-600 shrink-0">
                <AlertTriangle size={18} />
              </div>
              <div>
                <h4 className="text-sm font-bold">
                  {limitStatus.isExpired ? "Subscription Expired" : "Staff / User Limit Reached"}
                </h4>
                <p className="text-xs text-red-700 mt-0.5">
                  {limitStatus.isExpired 
                    ? "Your subscription is expired. You cannot add new staff members until renewed." 
                    : `You have reached the maximum allowed staff limit (${limitStatus.currentCount}/${limitStatus.maxCount} users). Please upgrade your plan or add an Extra User add-on.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate("/pricing")}
              className="w-full sm:w-auto justify-center px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg flex items-center gap-2 shadow transition-all shrink-0 sm:ml-4"
            >
              <span>{limitStatus.isExpired ? "Renew Plan" : "Upgrade Plan"}</span>
              <ArrowRight size={14} />
            </button>
          </div>
        )}

        {/* ── FORM ── */}
        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-6 gap-6 items-start">
          
          {/* BOX 1: IDENTITY (Spans 6 cols) */}
          <div className="lg:col-span-6 bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden transition-all hover:shadow-md h-full">
            <div className="px-6 py-4 bg-gradient-to-r from-blue-50/50 to-transparent border-b border-slate-100 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center text-blue-600">
                <User size={18} />
              </div>
              <h2 className="text-xs font-bold text-slate-800  ">Personal Identity</h2>
            </div>
            <div className="p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                  <Input 
                    label="Full Name" 
                    name="name" 
                    value={formData.name} 
                    onChange={handleChange} 
                    required 
                    error={errors.name}
                    placeholder="e.g. John Doe"
                    className="font-medium focus:border-blue-500 rounded-lg text-xs"
                    leftIcon={<User size={16} />}
                  />
                </div>
                <div>
                  <Input 
                    label="Email Address" 
                    name="email" 
                    type="email" 
                    value={formData.email} 
                    onChange={handleChange} 
                    required
                    tooltip="Email address is required for verification and login."
                    error={errors.email}
                    disabled={!!id} 
                    placeholder="john@example.com"
                    className="font-medium focus:border-blue-500 rounded-lg text-xs"
                    leftIcon={<Mail size={16} />}
                  />
                </div>
                <div>
                  <Input 
                    label="Mobile Number" 
                    name="mobile_number" 
                    value={formData.mobile_number} 
                    onChange={handleChange} 
                    required
                    tooltip="Mobile number is required for employee contact."
                    error={errors.mobile_number}
                    placeholder="+91 9876543210"
                    className="font-medium focus:border-blue-500 rounded-lg text-xs"
                    leftIcon={<Phone size={16} />}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* BOX 2: WORK & ACCESS (Spans 3 cols) */}
          <div className="lg:col-span-3 bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden transition-all hover:shadow-md h-full">
            <div className="px-6 py-4 bg-gradient-to-r from-blue-50/50 to-transparent border-b border-slate-100 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center text-blue-600">
                <Tag size={18} />
              </div>
              <h2 className="text-xs font-bold text-slate-800  ">Role & Joining</h2>
            </div>
            <div className="p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6">
              <div>
                <ReusableSelect 
                  label="Role" 
                  value={formData.role} 
                  onValueChange={handleRoleChange} 
                  options={roleOptions} 
                />
              </div>
              <div>
                <Input 
                  label="Joined Date" 
                  name="joinDate" 
                  type="date" 
                  value={formData.joinDate} 
                  onChange={handleChange} 
                  className="font-medium focus:border-blue-500 rounded-lg text-xs"
                  leftIcon={<Calendar size={16} />}
                />
              </div>
            </div>
          </div>

          {/* BOX 3: ADDRESS & FINANCIALS (Spans 3 cols) */}
          <div className="lg:col-span-3 bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden transition-all hover:shadow-md h-full">
            <div className="px-6 py-4 bg-gradient-to-r from-blue-50/50 to-transparent border-b border-slate-100 flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center text-blue-600">
                <MapPin size={18} />
              </div>
              <h2 className="text-xs font-bold text-slate-800  ">Location & Financials</h2>
            </div>
            <div className="p-4 sm:p-6 md:p-8 space-y-5 sm:space-y-6">
              <div>
                <Input 
                  label="Salary Range / Expectation" 
                  name="salary_range" 
                  value={formData.salary_range} 
                  onChange={handleChange} 
                  placeholder="e.g. 50000"
                  className="font-medium focus:border-blue-500 rounded-lg text-xs"
                  leftIcon={<FileText size={16} />}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Input 
                    label="Address" 
                    name="address" 
                    value={formData.address} 
                    onChange={handleChange} 
                    placeholder="Street, City, State"
                    className="font-medium focus:border-blue-500 rounded-lg text-xs"
                    leftIcon={<MapPin size={16} />}
                  />
                </div>
                <div>
                  <Input 
                    label="Zip Code" 
                    name="zip_code" 
                    value={formData.zip_code} 
                    onChange={handleChange} 
                    placeholder="123456"
                    className="font-medium focus:border-blue-500 rounded-lg text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

        </form>
      </div>
    </div>
  );
};

export default EmployeeForm;
