import React, { useState, useEffect } from 'react';
import { MessageSquare, Phone, Send, Copy, Check, Users, Search } from 'lucide-react';
import { api } from '../api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { Customer, Loan } from '../types.ts';

interface MessagesProps {
  initialCustomer?: Customer | null;
}

export const Messages: React.FC<MessagesProps> = ({ initialCustomer }) => {
  const { currentBranchId, branches } = useAuth();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState(initialCustomer?.id || '');
  const [templateType, setTemplateType] = useState<'PAYMENT' | 'UPCOMING' | 'OVERDUE' | 'GENERAL'>('PAYMENT');
  const [messageBody, setMessageBody] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [cRes, lRes] = await Promise.all([
          api.getCustomers({ branchId: currentBranchId || undefined }),
          api.getLoans({ branchId: currentBranchId || undefined })
        ]);
        setCustomers(cRes);
        setLoans(lRes);
        if (!selectedCustomerId && cRes.length > 0) {
          setSelectedCustomerId(cRes[0].id);
        }
      } catch (err) {
        console.error(err);
      }
    };
    load();
  }, [currentBranchId]);

  const selectedCustomer = customers.find(c => c.id === selectedCustomerId) || initialCustomer || customers[0];
  const customerLoan = loans.find(l => l.customer_id === selectedCustomerId && l.status === 'ACTIVE') || loans.find(l => l.customer_id === selectedCustomerId);

  // Generate template whenever customer or type changes
  useEffect(() => {
    if (!selectedCustomer) return;
    const branchName = selectedCustomer.branch_name || branches[0]?.name || 'Tawi la Kariakoo';
    const custName = `${selectedCustomer.first_name} ${selectedCustomer.last_name}`;
    const timestamp = new Date().toLocaleDateString('sw-TZ');
    const balance = customerLoan ? Number(customerLoan.remaining_balance).toLocaleString() : '0';
    const days = customerLoan ? customerLoan.duration_days : 30;

    let text = '';
    if (templateType === 'PAYMENT') {
      text = `Ndugu ${custName}\n${timestamp}\nLipa: TZS ${customerLoan ? Number(customerLoan.paid_amount || 0).toLocaleString() : '0'}\nSiku: ${days}\nBaki: TZS ${balance}\nDar es Salaam - ${branchName}`;
    } else if (templateType === 'UPCOMING') {
      text = `Habari Ndugu ${custName},\nTunakukumbusha tarehe ya mwisho ya kulipa rejesho lako la mkopo (${customerLoan?.reference_no || 'MKP'}) ni ${customerLoan?.due_date || 'hivi karibuni'}. Salio lililobaki ni TZS ${balance}. ${branchName}.`;
    } else if (templateType === 'OVERDUE') {
      text = `TAHADHARI: Ndugu ${custName},\nMkopo wako namba ${customerLoan?.reference_no || 'MKP'} umechelewa kulipwa. Deni lako ni TZS ${balance}. Tafadhali lipa mara moja kuepuka faini za kila siku. Wasiliana na ${branchName}.`;
    } else {
      text = `Habari Ndugu ${custName},\nUjumbe muhimu kutoka ${branchName}: Asante kwa kuwa mteja wetu wa uaminifu katika mfumo wa Microfinance.`;
    }
    setMessageBody(text);
  }, [selectedCustomerId, templateType, customers, loans]);

  const handleCopy = () => {
    navigator.clipboard.writeText(messageBody);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getSmsUrl = () => {
    if (!selectedCustomer?.phone) return '#';
    const cleanPhone = selectedCustomer.phone.replace(/[^0-9]/g, '');
    return `sms:${cleanPhone}?body=${encodeURIComponent(messageBody)}`;
  };

  const getWhatsAppUrl = () => {
    if (!selectedCustomer?.phone) return '#';
    let cleanPhone = selectedCustomer.phone.replace(/[^0-9]/g, '');
    if (cleanPhone.startsWith('0')) cleanPhone = '255' + cleanPhone.substring(1);
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageBody)}`;
  };

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 rounded-2xl border border-purple-100 shadow-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
            <MessageSquare className="h-6 w-6 text-purple-700" />
            Ujumbe kwa Wateja (SMS & WhatsApp Generator)
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Kuandaa ujumbe rasmi kwa kutumia template na taarifa halisi za miamala
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Controls */}
        <div className="lg:col-span-6 bg-white p-6 rounded-2xl border border-purple-100 shadow-xs space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Chagua Mteja *</label>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm font-semibold focus:border-purple-600"
            >
              {customers.map(c => (
                <option key={c.id} value={c.id}>
                  {c.first_name} {c.last_name} ({c.phone}) - {c.branch_name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Aina ya Template</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTemplateType('PAYMENT')}
                className={`rounded-xl p-2.5 text-xs font-bold border transition ${
                  templateType === 'PAYMENT' ? 'bg-purple-700 text-white border-purple-700' : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                1. Uthibitisho wa Malipo
              </button>
              <button
                type="button"
                onClick={() => setTemplateType('UPCOMING')}
                className={`rounded-xl p-2.5 text-xs font-bold border transition ${
                  templateType === 'UPCOMING' ? 'bg-purple-700 text-white border-purple-700' : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                2. Kikumbusho cha Rejesho
              </button>
              <button
                type="button"
                onClick={() => setTemplateType('OVERDUE')}
                className={`rounded-xl p-2.5 text-xs font-bold border transition ${
                  templateType === 'OVERDUE' ? 'bg-rose-700 text-white border-rose-700' : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                3. Deni Lililochelewa
              </button>
              <button
                type="button"
                onClick={() => setTemplateType('GENERAL')}
                className={`rounded-xl p-2.5 text-xs font-bold border transition ${
                  templateType === 'GENERAL' ? 'bg-purple-700 text-white border-purple-700' : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                4. Taarifa ya Kawaida
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Mhariri wa Ujumbe (Text Body)</label>
            <textarea
              rows={6}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              className="w-full rounded-xl border border-slate-300 p-3 text-xs sm:text-sm font-sans focus:border-purple-600 leading-relaxed"
            />
          </div>
        </div>

        {/* Live Preview & Direct Send */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl bg-purple-950 p-6 text-white border border-purple-900 shadow-md">
            <div className="flex items-center justify-between pb-3 border-b border-purple-800">
              <span className="text-xs uppercase font-bold text-purple-300">Hakikisho la Ujumbe wa Simu</span>
              <span className="font-mono text-xs text-purple-300">{selectedCustomer?.phone}</span>
            </div>

            <div className="mt-4 p-4 rounded-2xl bg-white/10 text-white text-xs sm:text-sm font-mono whitespace-pre-wrap leading-relaxed border border-white/10">
              {messageBody}
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                onClick={handleCopy}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-white/20 py-2.5 text-xs font-bold text-white hover:bg-white/30 transition"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Imenakiliwa!' : 'Nakili Ujumbe'}
              </button>

              <a
                href={getSmsUrl()}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-purple-600 py-2.5 text-xs font-bold text-white shadow hover:bg-purple-700 transition"
              >
                <Send className="h-4 w-4" />
                Fungua SMS ya Simu
              </a>

              <a
                href={getWhatsAppUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow hover:bg-emerald-700 transition"
              >
                <MessageSquare className="h-4 w-4" />
                Tuma WhatsApp
              </a>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-amber-50 text-xs text-amber-900 border border-amber-200">
            <strong>Ulinzi wa Faragha:</strong> Mfumo hautumi ujumbe kiholela bila kitendo cha moja kwa moja cha mtumiaji aliyeidhinishwa.
          </div>
        </div>
      </div>
    </div>
  );
};
