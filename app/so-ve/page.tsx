// Sổ vé merged into Kết quả ("Vé của tôi"); old links and bookmarks land there.
import { redirect } from 'next/navigation';
export default function OldTickets() { redirect('/ket-qua'); }
