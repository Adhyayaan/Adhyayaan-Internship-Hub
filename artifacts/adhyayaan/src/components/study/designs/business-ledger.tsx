import { BookOpenCheck } from 'lucide-react';
import { FieldbookCover } from './survey-fieldbook';
import type { BookDesign, CoverProps } from './types';
import './business-ledger.css';

/** A page from the practice business's bank account, drawn in the book's own ledger style. */
function LedgerPage() {
  const rows: [string, string, string, string][] = [
    ['01 Apr', 'Balance b/d', '1,48,500', ''],
    ['06 Apr', 'Green Valley School', '18,000', ''],
    ['07 Apr', 'Rent', '', '15,000'],
    ['08 Apr', 'Sales (UPI)', '14,160', ''],
    ['20 Apr', 'GST paid, March', '', '18,400'],
    ['24 Apr', 'Salary', '', '18,000'],
  ];
  return <div className="ledger-cover-page" role="img" aria-label="A ruled ledger page for the bank account of the practice business, April 2026, with debit and credit columns and a stamp reading Balanced.">
    <p className="ledger-cover-page-title"><span>Bank account</span><span>April 2026</span></p>
    <table aria-hidden>
      <thead><tr><th>Date</th><th>Particulars</th><th>Dr ₹</th><th>Cr ₹</th></tr></thead>
      <tbody>{rows.map(([date, item, dr, cr]) => <tr key={date + item}><td>{date}</td><td>{item}</td><td>{dr}</td><td>{cr}</td></tr>)}</tbody>
    </table>
    <span className="ledger-cover-stamp" aria-hidden>Balanced</span>
  </div>;
}

const LedgerCover = (props: CoverProps) => <FieldbookCover {...props} testId="cover-business-ledger"
  overline={<><BookOpenCheck aria-hidden size={16} /> Bookkeeper's Ledger</>} art={<LedgerPage />} />;

export const businessLedgerDesign: BookDesign = {
  id: 'business-ledger',
  fonts: 'family=Source+Serif+4:opsz,wght@8..60,600;8..60,700&family=IBM+Plex+Mono:wght@500;600',
  Cover: LedgerCover,
  contentsTitle: 'Ledger index',
  chapterLabel: (index) => `Folio ${index + 1}`,
  lessonLabel: (moduleIndex, lessonIndex) => `Entry ${moduleIndex + 1}.${lessonIndex + 1}`,
  blockLabels: { quiz: 'Self-check', glossary: 'Chart of terms', checklist: 'Month-end checklist', video: 'Office video', code: 'Workbook layout' },
  beforeYouBegin: 'Before you open the books',
};
