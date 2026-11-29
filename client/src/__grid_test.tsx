import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { store } from './store/store';
import { ToastProvider } from './context/ToastContext';
import ProductGridCard from './features/products/ProductGridCard';
import PersonIllustration from './components/PersonIllustration';
import './index.css';
const mk = (i: number, photos: string[], extra: Record<string, unknown> = {}) => ({
  id: 'p' + i, ref: 'D-3-0' + i, productName: ['Poussette Chicco Liteway', 'Body bébé coton 3 mois', 'Biberon Avent 260 ml', 'Lit parapluie avec matelas'][i % 4],
  PrixVente: [185, 12, 18, 95][i % 4], isDepot: i % 2 === 0, isPublished: i % 3 === 0, status: 'EN_VENTE', categoryId: 'c',
  subCategoryId: i === 1 ? null : 's', surcharge: i === 0 ? 0 : 2, photos: photos.map((p, k) => ({ id: 'ph' + i + k, photoDoc: p })), ...extra,
});
const items = [
  mk(0, ['http://localhost:5179/sticker%203.png', 'http://localhost:5179/sticker%204.png', 'http://localhost:5179/sticker%205.png']),
  mk(1, []),
  mk(2, ['http://localhost:5179/sticker%206.png']),
  mk(3, ['http://localhost:5179/sticker%207.png', 'http://localhost:5179/sticker%209.png']),
];
createRoot(document.getElementById('root')!).render(
  <Provider store={store}><MemoryRouter><ToastProvider>
    <div className="bd-ui bg-bd-bg p-3">
      <div className="mb-3 flex gap-3"><PersonIllustration gender="F" size={48} /><PersonIllustration gender="M" size={48} /><PersonIllustration gender={null} size={48} /></div>
      <ul className="grid grid-cols-2 gap-2.5">
        {items.map((p) => <ProductGridCard key={p.id} p={p as never} compact selecting={false} selected={false} onOpen={() => {}} onToggle={() => {}} onLabels={() => {}} />)}
      </ul>
    </div>
  </ToastProvider></MemoryRouter></Provider>,
);
