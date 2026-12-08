import { useState } from 'react';
import { useGetCoClientsQuery, useCreateCoClientMutation, useDeleteCoClientMutation, useGetCoClientProductHistoryQuery } from '../store/api/coClientApi';
import ReusableTable, { Column } from '../components/ReusableTable';
import Modal from '../components/Modal';
import AddressMapSelector from '../components/AddressMapSelector';
import { CoClient, CreateCoClientDto } from '../types';
import { Trash2, Eye, Package } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { useConfirmDialog } from '../components/ConfirmDialog';
import { apiErrorMessage } from '../lib/apiError';
import ExcelButton from '../components/ExcelButton';

const CoClientsPage = () => {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedCoClient, setSelectedCoClient] = useState<CoClient | null>(null);
  const [address, setAddress] = useState('');
  const [password, setPassword] = useState('');
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewCoClient, setViewCoClient] = useState<CoClient | null>(null);

  const { data, isLoading } = useGetCoClientsQuery({ page, limit, search });
  const [createCoClient] = useCreateCoClientMutation();
  const [deleteCoClient] = useDeleteCoClientMutation();
  const { showToast } = useToast();
  const { confirm, dialog } = useConfirmDialog();
  const { data: coClientHistory, isLoading: coClientHistoryLoading } = useGetCoClientProductHistoryQuery(
    viewCoClient?.id || '',
    { skip: !viewCoClient?.id }
  );

  const handleView = (coClient: CoClient) => {
    setViewCoClient(coClient);
    setViewModalOpen(true);
  };

  const handleAdd = () => {
    setSelectedCoClient(null);
    setAddress('');
    setPassword('');
    setIsModalOpen(true);
  };

  const handleDelete = (id: string) => {
    confirm({
      title: 'Supprimer le déposant',
      message: 'Êtes-vous sûr de vouloir supprimer ce déposant ?',
      confirmLabel: 'Supprimer',
      onConfirm: async () => {
        await deleteCoClient(id).unwrap();
        showToast('Déposant supprimé avec succès', 'success');
      },
    });
  };

  const handleExportCsv = () => {
    const token = localStorage.getItem('token');
    const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';
    fetch(`${baseUrl}/co-clients/export/csv`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.blob())
      .then((blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'co-clients.csv';
        a.click();
        showToast('Export CSV réussi', 'success');
      })
      .catch(() => showToast('Erreur lors de l\'export CSV', 'error'));
  };

  const handleExportPdf = () => {
    const token = localStorage.getItem('token');
    const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';
    fetch(`${baseUrl}/co-clients/export/pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.blob())
      .then((blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'co-clients.pdf';
        a.click();
        showToast('Export PDF réussi', 'success');
      })
      .catch(() => showToast('Erreur lors de l\'export PDF', 'error'));
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const opt = (k: string) => ((formData.get(k) as string) || '').trim() || undefined;
    const data: CreateCoClientDto = {
      firstName: (formData.get('firstName') as string).trim(),
      lastName: (formData.get('lastName') as string).trim(),
      address: address.trim() || undefined,
      email: opt('email'),
      phoneNumber: ((formData.get('phoneNumber') as string) || '').replace(/\D/g, '').slice(-8),
      RIB: opt('RIB')?.replace(/\s/g, ''),
      password: password || undefined,
    };

    if (data.password && data.password.length < 6) {
      showToast('Le mot de passe doit contenir au moins 6 caractères', 'error');
      return;
    }
    if (data.password && !data.email) {
      showToast('Un email est requis pour créer un accès avec mot de passe', 'error');
      return;
    }

    try {
      await createCoClient(data).unwrap();
      showToast('Déposant créé avec succès', 'success');
      setIsModalOpen(false);
      setSelectedCoClient(null);
    } catch (error) {
      showToast(apiErrorMessage(error, 'Erreur lors de la création'), 'error', 6000);
    }
  };

  const columns: Column<CoClient>[] = [
    { header: 'Prénom', accessor: 'firstName' },
    { header: 'Nom', accessor: 'lastName' },
    { header: 'Email', accessor: 'email' },
    { header: 'Téléphone', accessor: 'phoneNumber' },
    { header: 'RIB', accessor: 'RIB' },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold sm:text-3xl">Déposants</h1>
        <p className="bo-muted mt-2">Gérez les déposants et leurs comptes de connexion</p>
      </div>

      <ReusableTable
        toolbarExtra={<ExcelButton entity="co-clients" params={{ search }} compact />}
        data={data?.data || []}
        columns={columns}
        isLoading={isLoading}
        searchPlaceholder="Rechercher par nom, email, téléphone ou RIB..."
        onSearch={setSearch}
        pagination={
          data?.meta
            ? {
                page: data.meta.page,
                limit: data.meta.limit,
                total: data.meta.total,
                totalPages: data.meta.totalPages,
                onPageChange: setPage,
                onLimitChange: setLimit,
              }
            : undefined
        }
        actions={(row) => (
          <>
            <button
              onClick={() => handleView(row)}
              className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors"
              title="Voir les détails"
            >
              <Eye className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleDelete(row.id)}
              className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              title="Supprimer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </>
        )}
        onAdd={handleAdd}
        addButtonLabel="Ajouter un déposant"
        onExportCsv={handleExportCsv}
        onExportPdf={handleExportPdf}
      />

      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedCoClient(null);
          setAddress('');
        }}
        title="Ajouter un déposant"
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Prénom</label>
              <input
                type="text"
                name="firstName"
                required
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Nom</label>
              <input
                type="text"
                name="lastName"
                required
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Email <span className="text-gray-400">(optionnel)</span></label>
            <input
              type="email"
              name="email"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Téléphone (8 chiffres, sans +216)</label>
            <input
              type="tel"
              name="phoneNumber"
              inputMode="numeric"
              pattern="(\+?216)?\s?\d{2}\s?\d{3}\s?\d{3}"
              placeholder="55 863 578"
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
          </div>
          <div>
            <AddressMapSelector
              value={address}
              onChange={(addr) => setAddress(addr)}
              onPositionConfirm={() => undefined}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Mot de passe <span className="text-gray-400">(optionnel — le suivi se fait par le lien du contrat)</span></label>
            <div className="flex gap-2">
              <input
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={6}
                className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                placeholder="Minimum 6 caractères"
              />
              <button
                type="button"
                onClick={() => {
                  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#';
                  let p = '';
                  for (let i = 0; i < 10; i++) p += chars[Math.floor(Math.random() * chars.length)];
                  setPassword(p);
                }}
                className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-xs font-semibold hover:bg-gray-50"
              >
                Générer
              </button>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">RIB <span className="text-gray-400">(optionnel, 20 chiffres)</span></label>
            <input
              type="text"
              name="RIB"
              inputMode="numeric"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
            />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <button
              type="button"
              onClick={() => {
                setIsModalOpen(false);
                setSelectedCoClient(null);
              }}
              className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
            >
              Créer
            </button>
          </div>
        </form>
      </Modal>

      {/* View Modal */}
      <Modal
        isOpen={viewModalOpen}
        onClose={() => {
          setViewModalOpen(false);
          setViewCoClient(null);
        }}
        title="Détails du co-client"
        size="xl"
      >
        {viewCoClient && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Prénom</label>
                <p className="px-4 py-2 bg-gray-50 rounded-lg">{viewCoClient.firstName}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nom</label>
                <p className="px-4 py-2 bg-gray-50 rounded-lg">{viewCoClient.lastName}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                <p className="px-4 py-2 bg-gray-50 rounded-lg">{viewCoClient.email}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Téléphone</label>
                <p className="px-4 py-2 bg-gray-50 rounded-lg">{viewCoClient.phoneNumber}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">RIB</label>
                <p className="px-4 py-2 bg-gray-50 rounded-lg">{viewCoClient.RIB}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Adresse</label>
                <p className="px-4 py-2 bg-gray-50 rounded-lg">{viewCoClient.address || '-'}</p>
              </div>
            </div>

            <div className="pt-2">
              <label className="block text-sm font-semibold text-gray-900 mb-2">Historique des produits (apportés)</label>
              {coClientHistoryLoading ? (
                <div className="text-sm text-gray-500">Chargement...</div>
              ) : !coClientHistory || coClientHistory.length === 0 ? (
                <div className="text-sm text-gray-500">Aucun produit trouvé.</div>
              ) : (
                <div className="space-y-3">
                  {coClientHistory.map((p) => {
                    const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';
                    const photoUrl = p.photo
                      ? p.photo.startsWith('http')
                        ? p.photo
                        : `${baseUrl}${p.photo.startsWith('/') ? '' : '/'}${p.photo}`
                      : null;

                    return (
                      <div key={p.id} className="border border-gray-200 rounded-lg p-3 bg-white flex gap-3">
                        <div className="w-20 h-20 rounded-lg overflow-hidden bg-gray-100 flex-shrink-0">
                          {photoUrl ? (
                            <img src={photoUrl} alt={p.productName} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-gray-400">
                              <Package className="w-8 h-8" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <div className="text-sm font-semibold text-gray-900">{p.productName}</div>
                            <div className="text-xs text-gray-500">{new Date(p.createdAt).toLocaleDateString('fr-FR')}</div>
                          </div>
                          <div className="text-xs text-gray-600 mt-1">
                            {p.category?.categoryName ? <span>Catégorie: {p.category.categoryName} — </span> : null}
                            Prix vente: {p.PrixVente} TND
                          </div>
                          <div className="text-xs text-gray-600 mt-1">
                            Stock: {p.stockQuantity} — {p.isDepot ? 'Dépôt' : 'Achat'}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-4">
              <button
                onClick={() => {
                  setViewModalOpen(false);
                  setViewCoClient(null);
                }}
                className="px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors"
              >
                Fermer
              </button>
            </div>
          </div>
        )}
      </Modal>
      {dialog}
    </div>
  );
};

export default CoClientsPage;
