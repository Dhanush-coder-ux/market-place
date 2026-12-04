import { useState } from 'react';
import { DynamicForm, FieldConfig } from '../../components/common/DynamicForm';
import { useBusinessApi } from '../../context/BusinessApiContext';

export const CreateCustomerForm = () => {
  const { customer } = useBusinessApi();
  const [successData, setSuccessData] = useState<any>(null);

  const fields: FieldConfig[] = [
    { name: 'shop_id', label: 'Shop ID', type: 'text', required: true },
    { name: 'name', label: 'Customer Name (Extra)', type: 'text', required: false },
    { name: 'email', label: 'Email (Email or Mobile required)', type: 'email', required: false },
    { name: 'mobile_number', label: 'Mobile Number (Email or Mobile required)', type: 'text', required: false },
  ];

  const handleSubmit = async (data: Record<string, any>) => {
    setSuccessData(null);
    const email = String(data.email || '').trim();
    const mobile = String(data.mobile_number || '').trim();

    if (!email && !mobile) {
      throw new Error('Please provide either an email address or a mobile number.');
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('Please enter a valid email address.');
    }
    if (mobile) {
      const digits = mobile.replace(/\D/g, '');
      if (!/^[+\d\s\-()]+$/.test(mobile) || digits.length < 10 || digits.length > 15) {
        throw new Error('Please enter a valid mobile number (at least 10 digits).');
      }
    }

    const payload: Record<string, any> = { ...data };
    if (email) payload.email = email;
    else delete payload.email;
    if (mobile) payload.mobile_number = mobile;
    else delete payload.mobile_number;

    const response = await customer.createCustomer(payload);
    setSuccessData(response.datas);
  };

  return (
    <div className="p-4">
      <h2 className="text-xl font-bold mb-2 text-center">Create Customer</h2>
      <p className="text-xs text-slate-500 text-center mb-4">Provide at least an Email or Mobile Number.</p>
      <DynamicForm fields={fields} onSubmit={handleSubmit} submitLabel="Create Customer" />
      {successData && (
        <div className="mt-4 p-4 bg-green-100 text-green-800 rounded">
          <h3 className="font-bold">Success! Response Data:</h3>
          <pre className="text-xs sm:text-sm mt-2 overflow-x-auto whitespace-pre-wrap break-words">{JSON.stringify(successData, null, 2)}</pre>
        </div>
      )}
    </div>
  );
};
