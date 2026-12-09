import { useCallback, useState } from 'react';
import { Layers } from 'lucide-react';
import { LevelFormSheet, LevelList, ParentFilter, useLevelRows, type ParentKind, type Picked } from './SubLevels';
import { SegmentedFilter } from './ui';
import { useConfirmDialog } from './ConfirmDialog';
import { useToast } from '../context/ToastContext';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { apiErrorMessage } from '../lib/apiError';
import {
  SubSubCategoryInput,
  useCreateSubSubCategory1Mutation,
  useCreateSubSubCategory2Mutation,
  useCreateSubSubCategory3Mutation,
  useDeleteSubSubCategory1Mutation,
  useDeleteSubSubCategory2Mutation,
  useDeleteSubSubCategory3Mutation,
  useGetSubSubCategories1FeedInfiniteQuery,
  useGetSubSubCategories2FeedInfiniteQuery,
  useGetSubSubCategories3FeedInfiniteQuery,
  useUpdateSubSubCategory1Mutation,
  useUpdateSubSubCategory2Mutation,
  useUpdateSubSubCategory3Mutation,
} from '../store/api/subSubCategoryApi';

type Level = '1' | '2' | '3';

/** Row as returned by the API (parent chain included). */
interface Row {
  id: string;
  title: string;
  description?: string | null;
  subCategoryId?: string;
  subSubCategory1Id?: string;
  subSubCategory2Id?: string;
  subCategory?: { id: string; title: string; category?: { categoryName: string } };
  subSubCategory1?: { id: string; title: string; subCategory?: { title: string } };
  subSubCategory2?: { id: string; title: string; subSubCategory1?: { title: string } };
  _count?: { products: number };
}

const PARENT: Record<Level, { kind: ParentKind; label: string; key: 'subCategoryId' | 'subSubCategory1Id' | 'subSubCategory2Id' }> = {
  '1': { kind: 'sub', label: 'Sous-catégorie', key: 'subCategoryId' },
  '2': { kind: 'ssc1', label: 'Niveau 1', key: 'subSubCategory1Id' },
  '3': { kind: 'ssc2', label: 'Niveau 2', key: 'subSubCategory2Id' },
};

const parentOf = (r: Row): Picked => {
  const p = r.subCategory ?? r.subSubCategory1 ?? r.subSubCategory2;
  return p ? { id: p.id, label: p.title } : null;
};

const pathOf = (r: Row) => {
  const parts = r.subCategory
    ? [r.subCategory.category?.categoryName, r.subCategory.title]
    : r.subSubCategory1
      ? [r.subSubCategory1.subCategory?.title, r.subSubCategory1.title]
      : [r.subSubCategory2?.subSubCategory1?.title, r.subSubCategory2?.title];
  return parts.filter(Boolean).join(' › ');
};

export default function SubSubCategoriesPanel() {
  const [level, setLevelRaw] = useState<Level>('1');
  const [q, setQ] = useState('');
  const search = useDebouncedValue(q.trim());
  const [parent, setParent] = useState<Picked>(null);
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const setLevel = (l: Level) => (setLevelRaw(l), setParent(null));
  const { showToast } = useToast();
  const { confirm, dialog } = useConfirmDialog();

  const base = { search: search || undefined };
  const f1 = useGetSubSubCategories1FeedInfiniteQuery({ ...base, subCategoryId: parent?.id }, { skip: level !== '1' });
  const f2 = useGetSubSubCategories2FeedInfiniteQuery({ ...base, subSubCategory1Id: parent?.id }, { skip: level !== '2' });
  const f3 = useGetSubSubCategories3FeedInfiniteQuery({ ...base, subSubCategory2Id: parent?.id }, { skip: level !== '3' });
  const feed = level === '1' ? f1 : level === '2' ? f2 : f3;
  const map = useCallback((r: Row) => ({ id: r.id, title: r.title, description: r.description, path: pathOf(r), products: r._count?.products }), []);
  const { rows, total } = useLevelRows<Row>(feed, map);
  const byId = (id: string) => ((feed.data?.pages ?? []) as Array<{ data: Row[] }>).flatMap((p) => p.data).find((r) => r.id === id);

  const [create1] = useCreateSubSubCategory1Mutation();
  const [update1] = useUpdateSubSubCategory1Mutation();
  const [delete1] = useDeleteSubSubCategory1Mutation();
  const [create2] = useCreateSubSubCategory2Mutation();
  const [update2] = useUpdateSubSubCategory2Mutation();
  const [delete2] = useDeleteSubSubCategory2Mutation();
  const [create3] = useCreateSubSubCategory3Mutation();
  const [update3] = useUpdateSubSubCategory3Mutation();
  const [delete3] = useDeleteSubSubCategory3Mutation();
  const api = {
    '1': { create: create1, update: update1, remove: delete1 },
    '2': { create: create2, update: update2, remove: delete2 },
    '3': { create: create3, update: update3, remove: delete3 },
  }[level];
  const meta = PARENT[level];

  const askDelete = (id: string) =>
    confirm({
      title: 'Supprimer',
      message: `Supprimer « ${byId(id)?.title ?? ''} » ?`,
      confirmLabel: 'Supprimer',
      onConfirm: async () => {
        try {
          await api.remove(id).unwrap();
          showToast('Sous-sous-catégorie supprimée', 'success');
        } catch (e) {
          showToast(apiErrorMessage(e, 'Suppression impossible'), 'error');
        }
      },
    });

  const current = editing && editing !== 'new' ? editing : null;

  return (
    <>
      {dialog}
      <LevelList
        feed={feed}
        rows={rows}
        total={total}
        resetKey={`${level}|${search}|${parent?.id ?? ''}`}
        q={q}
        onQ={setQ}
        searchPlaceholder={`Rechercher (niveau ${level})`}
        filters={
          <>
            <SegmentedFilter<Level>
              label="Niveau"
              value={level}
              onChange={setLevel}
              options={[
                { value: '1', label: 'Niveau 1' },
                { value: '2', label: 'Niveau 2' },
                { value: '3', label: 'Niveau 3' },
              ]}
            />
            <ParentFilter key={level} kind={meta.kind} label={meta.label} icon={Layers} value={parent} onChange={setParent} />
          </>
        }
        noun={['sous-sous-catégorie', 'sous-sous-catégories']}
        addLabel="Nouvelle sous-sous-cat."
        onAdd={() => setEditing('new')}
        onEdit={(id) => setEditing(byId(id) ?? null)}
        onDelete={askDelete}
        emptyHint={`Ajoutez une sous-sous-catégorie de niveau ${level}.`}
      />
      {editing ? (
        <LevelFormSheet
          title={`${current ? 'Modifier' : 'Nouvelle'} · niveau ${level}`}
          parentKind={meta.kind}
          parentLabel={meta.label}
          initial={{ title: current?.title ?? '', description: current?.description ?? '', parent: current ? parentOf(current) : parent }}
          onClose={() => setEditing(null)}
          onSave={async ({ title, description, parentId }) => {
            const input: SubSubCategoryInput = { title, description, [meta.key]: parentId };
            try {
              if (current) await api.update({ id: current.id, data: input }).unwrap();
              else await api.create(input).unwrap();
              showToast(current ? 'Sous-sous-catégorie modifiée' : 'Sous-sous-catégorie créée', 'success');
            } catch (e) {
              showToast(apiErrorMessage(e, "Erreur lors de l'enregistrement"), 'error');
              throw e;
            }
          }}
        />
      ) : null}
    </>
  );
}
