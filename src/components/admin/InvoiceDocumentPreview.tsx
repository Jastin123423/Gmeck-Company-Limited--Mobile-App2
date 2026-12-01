import React from 'react';
import {
  LocalInvoice,
  formatInvoiceDateDDMMYYYY,
  formatInvoiceMoney,
  formatInvoiceNumber2,
} from '../../services/invoiceStorageService';

interface InvoiceDocumentPreviewProps {
  invoice: LocalInvoice;
}

/**
 * Exact screen representation of the professional A4 Invoice layout:
 * - Top-left Shop logo + Shop details (never company)
 * - Full-width bordered centered blue "INVOICE" divider header
 * - 3-column metadata row: Bill To | Ship To | INV# & DD-MM-YYYY date
 * - Clean grid table with corporate blue header (#4a74b8): Sr no. | Product | Qty | Rate | Amount
 * - Below table: Please Note (left) | Total, Blue Grand Total bar, Balance (right)
 * - Right-aligned Signature image + Name + Signature
 * - 3-column boxed footer: Payable To | Banking Details | Other Details
 */
export const InvoiceDocumentPreview: React.FC<InvoiceDocumentPreviewProps> = ({ invoice }) => {
  const currencyPrefix = invoice.currencyPrefix || 'Sh';
  const items = invoice.items || [];

  const formatTaxLabel = (raw?: string) => {
    const clean = (raw || '').trim();
    if (!clean) return '';
    return /^tax\s*id/i.test(clean) ? clean : `Tax Id : ${clean}`;
  };

  const shopTaxLine = formatTaxLabel(invoice.shopTaxId);
  const billTaxLine = formatTaxLabel(invoice.billToTaxId);

  return (
    <div
      id="invoice-document-preview"
      className="bg-white text-slate-900 w-full max-w-[820px] mx-auto shadow-2xl border border-slate-200 rounded-sm px-5 py-6 sm:px-9 sm:py-8 select-text"
      style={{ fontFamily: "'Helvetica Neue', Helvetica, Arial, sans-serif" }}
    >
      {/* 1. TOP-LEFT SHOP LOGO & SHOP DETAILS (SHOP ONLY) */}
      <div className="mb-5">
        {invoice.shopLogoUrl && (
          <div className="mb-2.5">
            <img
              src={invoice.shopLogoUrl}
              alt={`${invoice.shopName} logo`}
              referrerPolicy="no-referrer"
              className="max-h-20 max-w-[210px] w-auto h-auto object-contain"
            />
          </div>
        )}

        <div className="text-[15px] sm:text-[17px] font-extrabold text-slate-950 leading-tight tracking-tight">
          {invoice.shopName || 'Shop Name'}
        </div>

        {invoice.shopSubtitle?.trim() && (
          <div className="text-[13px] sm:text-[15px] font-bold text-slate-900 leading-snug mt-0.5">
            {invoice.shopSubtitle.trim()}
          </div>
        )}

        <div className="mt-1 space-y-0.5 text-[11px] sm:text-[12px] text-slate-700 leading-snug">
          {invoice.shopAddress?.trim() && <div>{invoice.shopAddress.trim()}</div>}
          {invoice.shopPhone?.trim() && <div>{invoice.shopPhone.trim()}</div>}
          {invoice.shopEmail?.trim() && <div>{invoice.shopEmail.trim()}</div>}
          {shopTaxLine && <div>{shopTaxLine}</div>}
        </div>
      </div>

      {/* 2. CENTERED "INVOICE" HEADER BETWEEN TWO HORIZONTAL LINES */}
      <div className="border-t border-b border-slate-500 py-1.5 text-center my-4">
        <div className="text-[19px] sm:text-[22px] font-normal tracking-wide text-[#4a74b8] leading-none">
          INVOICE
        </div>
      </div>

      {/* 3. THREE-COLUMN METADATA BAND: BILL TO | SHIP TO | INV# & DATE */}
      <div className="grid grid-cols-12 gap-3 mb-5 text-[11px] sm:text-[12px] leading-snug">
        {/* Bill To */}
        <div className="col-span-5 pr-2">
          <div className="text-slate-600 text-[10.5px] sm:text-[11px] mb-0.5">Bill To</div>
          <div className="font-bold text-slate-950 uppercase break-words">
            {invoice.billToName || '—'}
          </div>
          {invoice.billToAddress?.trim() && (
            <div className="text-slate-700 break-words">{invoice.billToAddress.trim()}</div>
          )}
          {invoice.billToEmail?.trim() && (
            <div className="text-slate-700 break-all">{invoice.billToEmail.trim()}</div>
          )}
          {invoice.billToPhone?.trim() && (
            <div className="text-slate-700">{invoice.billToPhone.trim()}</div>
          )}
          {billTaxLine && <div className="text-slate-700">{billTaxLine}</div>}
        </div>

        {/* Ship To */}
        <div className="col-span-4 px-1">
          {invoice.shipTo?.trim() && (
            <>
              <div className="text-slate-600 text-[10.5px] sm:text-[11px] mb-0.5">Ship To</div>
              <div className="text-slate-900 whitespace-pre-line break-words">
                {invoice.shipTo.trim()}
              </div>
            </>
          )}
        </div>

        {/* Invoice Number & DD-MM-YYYY Date */}
        <div className="col-span-3 text-right">
          <div className="text-[18px] sm:text-[22px] font-extrabold text-slate-950 leading-tight tracking-tight">
            {invoice.invoiceNumber || 'INV1'}
          </div>
          <div className="text-[11px] sm:text-[12px] font-bold text-slate-900 mt-0.5 tabular-nums">
            {formatInvoiceDateDDMMYYYY(invoice.invoiceDate)}
          </div>
        </div>
      </div>

      {/* 4. PRODUCTS GRID TABLE */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[11px] sm:text-[12px]">
          <thead>
            <tr className="bg-[#4a74b8] text-white">
              <th className="border border-[#4a74b8] px-2 py-1.5 text-center font-semibold w-[9%]">
                Sr no.
              </th>
              <th className="border border-[#4a74b8] px-2.5 py-1.5 text-left font-semibold w-[47%]">
                Product
              </th>
              <th className="border border-[#4a74b8] px-2 py-1.5 text-right font-semibold w-[12%]">
                Qty
              </th>
              <th className="border border-[#4a74b8] px-2.5 py-1.5 text-right font-semibold w-[16%]">
                Rate
              </th>
              <th className="border border-[#4a74b8] px-2.5 py-1.5 text-right font-semibold w-[16%]">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="border border-slate-300 px-3 py-4 text-center text-slate-400 italic"
                >
                  No products added yet
                </td>
              </tr>
            ) : (
              items.map((item, idx) => (
                <tr key={item.id || idx} className="bg-white">
                  <td className="border border-slate-300 px-2 py-1.5 text-center text-slate-800 tabular-nums">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-left font-bold text-slate-950 break-words">
                    {item.productName || '—'}
                  </td>
                  <td className="border border-slate-300 px-2 py-1.5 text-right font-bold text-slate-950 tabular-nums">
                    {formatInvoiceNumber2(Number(item.quantity) || 0)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-right font-bold text-slate-950 tabular-nums">
                    {formatInvoiceNumber2(Number(item.rate) || 0)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-1.5 text-right font-bold text-slate-950 tabular-nums">
                    {formatInvoiceNumber2(Number(item.amount) || 0)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* 5. PLEASE NOTE (LEFT) + TOTAL / BLUE GRAND TOTAL / BALANCE (RIGHT) */}
      <div className="grid grid-cols-12 gap-5 mt-5 items-start text-[11px] sm:text-[12px]">
        {/* Please Note */}
        <div className="col-span-12 sm:col-span-7">
          <div className="border-t border-b border-slate-500 py-1 font-bold text-slate-950">
            Please Note
          </div>
          {invoice.pleaseNote?.trim() && (
            <div className="mt-1.5 text-slate-700 whitespace-pre-line leading-relaxed">
              {invoice.pleaseNote.trim()}
            </div>
          )}
        </div>

        {/* Totals Column */}
        <div className="col-span-12 sm:col-span-5">
          <div className="border-t border-b border-slate-500 py-1 flex items-center justify-between font-bold text-slate-950">
            <span>Total</span>
            <span className="tabular-nums">{formatInvoiceMoney(invoice.total, currencyPrefix)}</span>
          </div>

          <div className="bg-[#4a74b8] text-white px-1.5 py-1.5 mt-1 flex items-center justify-between font-medium">
            <span>Grand Total</span>
            <span className="tabular-nums">
              {formatInvoiceMoney(invoice.grandTotal, currencyPrefix)}
            </span>
          </div>

          <div className="px-1 py-1.5 flex items-center justify-between text-slate-900">
            <span>Balance</span>
            <span className="tabular-nums">
              {formatInvoiceMoney(invoice.balance, currencyPrefix)}
            </span>
          </div>
        </div>
      </div>

      {/* 6. RIGHT-ALIGNED SIGNATURE BLOCK */}
      <div className="mt-7 mb-5 flex justify-end">
        <div className="w-48 text-center">
          <div className="h-14 flex items-center justify-center">
            {invoice.signatureImageUrl && (
              <img
                src={invoice.signatureImageUrl}
                alt="Signature"
                referrerPolicy="no-referrer"
                className="max-h-14 max-w-[160px] w-auto h-auto object-contain"
              />
            )}
          </div>
          {invoice.signatureName?.trim() && (
            <div className="text-[11px] text-slate-700 tracking-wide mt-1">
              {invoice.signatureName.trim()}
            </div>
          )}
          <div className="text-[11.5px] font-bold text-slate-950">Signature</div>
        </div>
      </div>

      {/* 7. THREE-COLUMN BOXED FOOTER: PAYABLE TO | BANKING DETAILS | OTHER DETAILS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-300 text-[11px] leading-relaxed">
        <div className="p-2.5 sm:border-r border-b sm:border-b-0 border-slate-300 min-h-[88px]">
          <div className="font-bold text-slate-950 mb-0.5">Payable To</div>
          <div className="text-slate-700 whitespace-pre-line break-words">
            {invoice.payableTo?.trim() || ''}
          </div>
        </div>

        <div className="p-2.5 sm:border-r border-b sm:border-b-0 border-slate-300 min-h-[88px]">
          <div className="font-bold text-slate-950 mb-0.5">Banking Details</div>
          <div className="text-slate-700 whitespace-pre-line break-words">
            {invoice.bankingDetails?.trim() || ''}
          </div>
        </div>

        <div className="p-2.5 min-h-[88px]">
          <div className="font-bold text-slate-950 mb-0.5">Other Details</div>
          <div className="text-slate-700 whitespace-pre-line break-words">
            {invoice.otherDetails?.trim() || ''}
          </div>
        </div>
      </div>
    </div>
  );
};
