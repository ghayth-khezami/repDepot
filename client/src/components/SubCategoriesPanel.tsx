import { useCallback, useState } from 'react';
import { Tag } from 'lucide-react';
import {
  SubCategory,
  useCreateSubCategoryMutation,
  useDeleteSubCategoryMutation,
  useGetSubCategoriesFeedInfiniteQuery,
  useUpdateSubCategoryMutation,
} from '../store/api/subCategoryApi';
import { LevelFormSheet, LevelList, ParentFilter, useLevelRows, type Picked } from './SubLevels';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useToast } from '../context/ToastContext';
import { useConfirmDialog } from './ConfirmDialog';
import { apiErrorMessage } from '../lib/apiError';

const SubCategoriesPanel = () => {
  const [q, setQ] = useState('');
  const search = useDebouncedValue(q.trim());
  const [category, setCategory] = useState<Picked>(null);
  /** null = closed, 'new' = create, else the row being edited */
  const [editing, setEditing] = useState<SubCategory | 'new' | null>(null);

  const feed = useGetSubCategoriesFeedInfiniteQuery({ search: search || undefined, categoryId: category?.id });
  const map = useCallback(
    (s: SubCategory) => ({ id: s.id, title: s.title, description: s.description, path: s.category?.categoryName, products: s._count?.products }),
    [],
  );
  const { rows, total } = useLevelRows<SubCategory>(feed, map);
  const byId = (id: string) => ((feed.data?.pages ?? []) as Array<{ data: SubCategory[] }>).flatMap((p) => p.data).find((s) => s.id === id);

  const [createSub] = useCreateSubCategoryMutation();
  const [updateSub] = useUpdateSubCategoryMutation();
  const [deleteSub] = useDeleteSubCategoryMutation();
  const { showToast } = useToast();
  const { confirm, dialog } = useConfirmDialog();

  const askDelete = (id: string) => {
    const row = byId(id);
    confirm({
      title: 'Supprimer la sous-catégorie',
      message: `Supprimer « ${row?.title ?? ''} » ?`,
      confirmLabel: 'Supprimer',
      onConfirm: async () => {
        try {
          await deleteSub(id).unwrap();
          showToast('Sous-catégorie supprimée', 'success');
        } catch (e) {
          showToast(apiErrorMessage(e, 'Suppression impossible'), 'error');
        }
      },
    });
  };

  const current = editing && editing !== 'new' ? editing : null;

  return (
    <>
      {dialog}
      <LevelList
        feed={feed}
        rows={rows}
        total={total}
        resetKey={`${search}|${category?.id ?? ''}`}
        q={q}
        onQ={setQ}
        searchPlaceholder="Rechercher une sous-catégorie"
        filters={<ParentFilter kind="category" label="Catégorie" icon={Tag} value={category} onChange={setCategory} />}
        noun={['sous-catégorie', 'sous-catégories']}
        addLabel="Nouvelle sous-catégorie"
        onAdd={() => setEditing('new')}
        onEdit={(id) => setEditing(byId(id) ?? null)}
        onDelete={askDelete}
        emptyHint="Ajoutez une sous-catégorie à un rayon."
      />
      {editing ? (
        <LevelFormSheet
          title={current ? 'Modifier la sous-catégorie' : 'Nouvelle sous-catégorie'}
          parentKind="category"
          parentLabel="Catégorie"
          initial={{
            title: current?.title ?? '',
            description: current?.description ?? '',
            parent: current ? (current.category ? { id: current.category.id, label: current.category.categoryName } : { id: current.categoryId, label: '—' }) : category,
          }}
          onClose={() => setEditing(null)}
          onSave={async ({ title, description, parentId }) => {
            try {
              if (current) await updateSub({ id: current.id, data: { title, description, categoryId: parentId } }).unwrap();
              else await createSub({ title, description, categoryId: parentId }).unwrap();
              showToast(current ? 'Sous-catégorie modifiée' : 'Sous-catégorie créée', 'success');
            } catch (e) {
              showToast(apiErrorMessage(e, "Erreur lors de l'enregistrement"), 'error');
              throw e;
            }
          }}
        />
      ) : null}
    </>
  );
};

export default SubCategoriesPanel;
