import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { Button } from './components/ui/button';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { entryCount } from './entry-count';
import { monthsText } from './experience';
import { controlClass } from './form-fields';
import { useServerForm } from './form-state';
import { EditItemPage, NewItemPage } from './item-form-page';
import { ItemListPage, ItemUl } from './item-list-page';
import { DeleteIcon, EditIcon, SettingsIcon } from './lib/icons';
import { cn } from './lib/utils';
import { ListItemLink } from './list-item-link';
import { skillTools } from './list-tools';
import {
  emptySkillForm,
  groupSkills,
  groupSkillsByLevel,
  maxProficiency,
  proficiencyLevels,
  proficiencyName,
  proficiencyText,
  skillApi,
  skillCategories,
  skillCategoryLabels,
  skillFieldOf,
  type SkillForm,
  type SkillGrouping,
  skillList,
  type SkillPaths,
  type SkillWithUsage,
  toSkillForm,
  toSkillInput,
} from './skill-data';
import { TextBlocks } from './text-blocks';

/**
 * Five dots, the first `value` filled, then "4/5 · Advanced". The dots and the short text are hidden
 * from screen readers, which read the full sentence instead ("Proficiency 4 of 5, Advanced").
 */
function Proficiency({ value }: { value: number }) {
  const name = proficiencyName(value);
  return (
    <p className="flex items-center gap-2 text-body-sm text-muted-foreground">
      <span aria-hidden className="flex gap-1">
        {Array.from({ length: maxProficiency }, (_, index) => (
          <span
            key={index}
            className={cn(
              // 60% keeps an empty dot's outline at 3:1 or more on the white card, not only the dark one.
              'size-2.5 rounded-full border border-foreground/60',
              index < value ? 'bg-foreground' : 'bg-transparent',
            )}
          />
        ))}
      </span>
      <span aria-hidden>
        {value}/{maxProficiency}
        {name ? ` · ${name}` : ''}
      </span>
      <span className="sr-only">{proficiencyText(value)}</span>
    </p>
  );
}

/** "3 projects · 1 year 7 months": how many projects used the skill and the time they cover (#225). */
function usageText(skill: SkillWithUsage) {
  const count = skill.projects.length;
  if (count === 0) return null;
  return `${count} ${count === 1 ? 'project' : 'projects'} · ${monthsText(skill.usedMonths)}`;
}

function SkillItem({
  skill,
  paths,
  onDelete,
  showCategory,
}: {
  skill: SkillWithUsage;
  paths: SkillPaths;
  onDelete: (skill: SkillWithUsage) => Promise<void>;
  /** The level view shows the category on each skill, since the group no longer names it. */
  showCategory: boolean;
}) {
  const titleId = `skill-${skill.id}`;
  return (
    <li aria-labelledby={titleId} className="flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        {/* break-keep keeps Korean words whole; wrap-anywhere still breaks a long unspaced name at 390px. */}
        <h3 id={titleId} className="text-body font-semibold wrap-anywhere break-keep">
          {skill.name}
        </h3>
        <Proficiency value={skill.proficiency} />
      </div>
      {showCategory ? (
        <p className="text-body-sm text-muted-foreground">{skillCategoryLabels[skill.category]}</p>
      ) : null}
      <TextBlocks
        entries={[
          ['Notes', skill.memo],
          ['Used in', usageText(skill)],
          [
            'Projects',
            skill.projects.length > 0
              ? skill.projects.map((project) => project.name).join(', ')
              : null,
          ],
        ]}
      />
      <div className="flex flex-wrap gap-2 pt-1">
        <Button asChild variant="outline" size="sm">
          <ListItemLink to={paths.edit(skill.id)} aria-label={`Edit ${skill.name}`}>
            <EditIcon aria-hidden />
            Edit
          </ListItemLink>
        </Button>
        <ConfirmDialog
          title="Delete this skill?"
          description={
            <span className="wrap-anywhere break-keep">
              &apos;{skill.name}&apos; will be deleted. This cannot be undone.
            </span>
          }
          onConfirm={() => onDelete(skill)}
          trigger={
            <Button variant="outline" size="sm" aria-label={`Delete ${skill.name}`}>
              <DeleteIcon aria-hidden />
              Delete
            </Button>
          }
        />
      </div>
    </li>
  );
}

const groupParam = 'group';

/** The "Group by" switch and the groups below it. The choice lives in the address (`?group=level`). */
function SkillGroups({
  rows,
  paths,
  onDelete,
}: {
  rows: SkillWithUsage[];
  paths: SkillPaths;
  onDelete: (skill: SkillWithUsage) => Promise<void>;
}) {
  const [params, setParams] = useSearchParams();
  const grouping: SkillGrouping = params.get(groupParam) === 'level' ? 'level' : 'category';
  const setGrouping = (next: SkillGrouping) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current);
        if (next === 'level') copy.set(groupParam, 'level');
        else copy.delete(groupParam);
        return copy;
      },
      { replace: true },
    );
  const groups =
    grouping === 'level'
      ? groupSkillsByLevel(rows).map((group) => ({
          key: `level-${String(group.level.value)}`,
          label: `${group.level.name} (${String(group.level.value)}/${String(maxProficiency)})`,
          meaning: group.level.criterion,
          skills: group.skills,
        }))
      : groupSkills(rows).map((group) => ({
          key: group.category,
          label: skillCategoryLabels[group.category],
          meaning: null,
          skills: group.skills,
        }));
  return (
    <>
      <div className="flex items-center gap-2">
        <Label htmlFor="skill-group-by">Group by</Label>
        <select
          id="skill-group-by"
          className={cn(controlClass, 'h-9 w-auto')}
          value={grouping}
          onChange={(e) => setGrouping(e.target.value === 'level' ? 'level' : 'category')}
        >
          <option value="category">Category</option>
          <option value="level">Level</option>
        </select>
      </div>
      {groups.map((group) => (
        // A plain group, not a landmark: six regions would crowd the landmark list, and
        // the heading already lets a screen reader jump between groups.
        <div key={group.key} className="flex flex-col gap-3">
          <h2 className="flex flex-wrap items-baseline gap-x-2">
            {group.label}{' '}
            <span className="text-body-sm font-normal text-muted-foreground">
              {entryCount(group.skills.length)}
            </span>
          </h2>
          {group.meaning ? (
            <p className="text-body-sm break-keep text-muted-foreground">{group.meaning}</p>
          ) : null}
          {/* Unnamed: the heading just above names it, and the list itself says how many items. */}
          <ItemUl>
            {group.skills.map((skill) => (
              <SkillItem
                key={skill.id}
                skill={skill}
                paths={paths}
                onDelete={onDelete}
                showCategory={grouping === 'level'}
              />
            ))}
          </ItemUl>
        </div>
      ))}
    </>
  );
}

export function SkillList({ paths }: { paths: SkillPaths }) {
  return (
    <ItemListPage<SkillWithUsage>
      list={skillList}
      title="Skills"
      noun="skills"
      addLabel="Add skill"
      addTo={paths.create}
      empty={{
        icon: <SettingsIcon />,
        title: 'No skills added yet',
        description: 'Add a skill and it will appear here by category, strongest first.',
      }}
      deleteNoun="skill"
      deleteName={(row) => row.name}
      removeRow={(row) => skillApi.remove(row.id)}
      tools={skillTools}
      renderRows={(rows, onDelete) => <SkillGroups rows={rows} paths={paths} onDelete={onDelete} />}
    />
  );
}

function SkillFields({
  initial,
  submitLabel,
  cancelTo,
  onSubmit,
}: {
  initial: SkillForm;
  submitLabel: string;
  cancelTo: string;
  onSubmit: (form: SkillForm) => Promise<unknown>;
}) {
  const [form, setForm] = useState(initial);
  const { fieldId, describe, errorFor, clearOnEdit, submit, actions, pending } = useServerForm(
    skillFieldOf,
    {
      conflictField: 'name',
      value: form,
    },
  );
  const set = (field: keyof SkillForm) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));
  const proficiency = describe('proficiency');
  const invalid = proficiency['aria-invalid'] === true;

  return (
    // The server checks every rule and answers in English, so the browser's own checks are off.
    <form
      noValidate
      onChange={clearOnEdit}
      onSubmit={submit(() => onSubmit(form))}
      className="flex max-w-2xl flex-col gap-5"
      aria-busy={pending || undefined}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={fieldId('name')}>Skill name</Label>
        <Input
          id={fieldId('name')}
          maxLength={50}
          autoComplete="off"
          value={form.name}
          onChange={(e) => set('name')(e.target.value)}
          {...describe('name')}
        />
        {errorFor('name')}
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor={fieldId('category')}>Category</Label>
        <select
          id={fieldId('category')}
          className={cn(controlClass, 'h-9 sm:max-w-xs')}
          value={form.category}
          onChange={(e) => set('category')(e.target.value)}
          {...describe('category')}
        >
          {skillCategories.map((value) => (
            <option key={value} value={value}>
              {skillCategoryLabels[value]}
            </option>
          ))}
        </select>
        {errorFor('category')}
      </div>
      {/* Native radios: arrow keys move between steps; each is named by its step, described by its criterion. */}
      <fieldset className="flex flex-col gap-2" aria-describedby={proficiency['aria-describedby']}>
        <legend className="mb-2 text-body-sm font-medium">Proficiency</legend>
        <div className="flex flex-col gap-1">
          {proficiencyLevels.map((level, index) => {
            // The first radio carries the field id, so a message about the field moves focus here.
            const id =
              index === 0 ? fieldId('proficiency') : `${fieldId('proficiency')}-${level.value}`;
            // Named by the step alone, so each arrow-key move reads "4 · Advanced" first; the criterion and
            // any message about the field follow as its description.
            const describedBy = [
              `${id}-criterion`,
              invalid ? `${fieldId('proficiency')}-error` : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <label
                key={level.value}
                htmlFor={id}
                className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-transparent px-3 py-2 has-checked:border-input has-checked:bg-accent has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
              >
                <input
                  id={id}
                  type="radio"
                  name={fieldId('proficiency')}
                  value={String(level.value)}
                  checked={form.proficiency === String(level.value)}
                  onChange={(e) => set('proficiency')(e.target.value)}
                  aria-labelledby={`${id}-title`}
                  aria-describedby={describedBy}
                  className="mt-1 size-4 shrink-0 accent-primary"
                />
                <span className="flex flex-col text-body-sm font-medium">
                  <span id={`${id}-title`}>{`${String(level.value)} · ${level.name}`}</span>
                  <span
                    id={`${id}-criterion`}
                    className="font-normal break-keep text-muted-foreground"
                  >
                    {level.criterion}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        {errorFor('proficiency')}
      </fieldset>
      <div className="flex flex-col gap-2">
        <Label htmlFor={fieldId('memo')}>Notes</Label>
        <textarea
          id={fieldId('memo')}
          rows={3}
          maxLength={2000}
          className={cn(controlClass, 'min-h-20 py-2')}
          value={form.memo}
          onChange={(e) => set('memo')(e.target.value)}
          {...describe('memo')}
        />
        {errorFor('memo')}
      </div>
      {actions({ submitLabel, cancelTo })}
    </form>
  );
}

export function NewSkill({ paths }: { paths: SkillPaths }) {
  return (
    <NewItemPage
      paths={paths}
      listPath={skillList.path}
      texts={{ noun: 'skill', backLabel: 'Skill list' }}
      initial={emptySkillForm}
      create={async (form) => (await skillApi.create(toSkillInput(form))).skill.name}
      Fields={SkillFields}
    />
  );
}

export function EditSkill({ paths }: { paths: SkillPaths }) {
  return (
    <EditItemPage
      paths={paths}
      texts={{ noun: 'skill', backLabel: 'Skill list' }}
      list={skillList}
      toForm={toSkillForm}
      update={(item, form) => skillApi.update(item.id, toSkillInput(form))}
      Fields={SkillFields}
    />
  );
}
