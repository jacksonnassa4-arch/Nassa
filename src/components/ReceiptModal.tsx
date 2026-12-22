import React from 'react';
import { Printer, X, CheckCircle, ShieldCheck } from 'lucide-react';
import { ReceiptData } from '../types.ts';

interface ReceiptModalProps {
  receipt: ReceiptData | null;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ receipt, onClose }) => {
  if (!receipt) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header toolbar */}
        <div className="flex items-center justify-between border-b border-purple-100 bg-purple-900 px-6 py-4 text-white">
          <div className="flex items-center gap-2">
            <CheckCircle className="h-5 w-5 text-emerald-400" />
            <h3 className="font-bold text-lg">Stakabadhi ya Malipo</h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-purple-200 hover:bg-purple-800 hover:text-white transition"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Printable Receipt Body */}
        <div id="printable-receipt" className="p-6 text-slate-800">
          <div className="border border-dashed border-purple-200 rounded-xl p-5 bg-purple-50/30">
            {/* Header info */}
            <div className="text-center pb-4 border-b border-purple-200">
              <h2 className="text-xl font-extrabold text-purple-950 uppercase tracking-wide">
                {receipt.companyName || 'MICROFINANCE'}
              </h2>
              <p className="text-xs font-semibold text-purple-700 mt-0.5">
                {receipt.branchName}
              </p>
              <div className="inline-block mt-2 px-3 py-0.5 rounded-full bg-purple-100 text-purple-900 text-xs font-bold uppercase tracking-wider">
                Stakabadhi Rasmi
              </div>
            </div>

            {/* Receipt Meta */}
            <div className="grid grid-cols-2 gap-2 text-xs py-3 border-b border-purple-100">
              <div>
                <span className="text-slate-500">Namba ya Stakabadhi:</span>
                <p className="font-mono font-bold text-purple-900 text-sm">{receipt.receiptNo}</p>
              </div>
              <div className="text-right">
                <span className="text-slate-500">Tarehe na Saa:</span>
                <p className="font-medium text-slate-800">{new Date(receipt.date).toLocaleString('sw-TZ')}</p>
              </div>
            </div>

            {/* Customer & Loan info */}
            <div className="py-3 space-y-2 text-sm border-b border-purple-100">
              <div className="flex justify-between">
                <span className="text-slate-500">Mteja:</span>
                <span className="font-bold text-slate-900">{receipt.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Simu:</span>
                <span className="font-mono text-slate-700">{receipt.customerPhone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Namba ya Mkopo:</span>
                <span className="font-mono font-bold text-purple-900">{receipt.loanReference}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Aina ya Muamala:</span>
                <span className="font-semibold px-2 py-0.5 rounded bg-purple-100 text-purple-800 text-xs">
                  {receipt.transactionType}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Njia ya Malipo:</span>
                <span className="font-semibold text-slate-800">{receipt.paymentMethod}</span>
              </div>
            </div>

            {/* Financial Figures */}
            <div className="py-4 space-y-2.5">
              <div className="flex justify-between items-center text-sm">
                <span className="text-slate-600">Deni Kabla ya Malipo:</span>
                <span className="font-mono font-medium text-slate-700">
                  TZS {Number(receipt.debtBefore).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between items-center p-3 rounded-xl bg-purple-700 text-white font-bold">
                <span className="text-sm">Kiasi Kilichopokelewa:</span>
                <span className="text-lg font-mono">
                  TZS {Number(receipt.amountReceived).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between items-center text-sm pt-1">
                <span className="text-slate-700 font-semibold">Deni Lililobaki:</span>
                <span className="font-mono font-bold text-purple-900 text-base">
                  TZS {Number(receipt.debtAfter).toLocaleString()}
                </span>
              </div>
            </div>

            {/* Footer & Signature */}
            <div className="pt-4 border-t border-purple-200 text-xs text-slate-500 space-y-3">
              <div className="flex justify-between">
                <span>Aliyepokea: <strong className="text-slate-700">{receipt.receivedBy}</strong></span>
                <span className="flex items-center gap-1 text-emerald-600 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5" /> Mfumo Umeidhinisha
                </span>
              </div>
              <p className="text-center italic text-[11px] text-slate-400">
                "Ahsante kwa kulipa kwa wakati. Utunzaji wa kumbukumbu ni msingi wa uaminifu."
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
          <button
            onClick={onClose}
            className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-200 transition"
          >
            Funga
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-2 rounded-xl bg-purple-700 px-5 py-2.5 text-sm font-bold text-white shadow-md shadow-purple-200 hover:bg-purple-800 transition active:scale-95"
          >
            <Printer className="h-4 w-4" />
            Chapa Stakabadhi
          </button>
        </div>
      </div>
    </div>
  );
};
