import { type ReactNode, useState } from 'react';

import { useListQuery, useRefreshList } from './list-query';
import { skillApi, skillList } from './skill-data';
import { TagInput } from './ui-local/tag-input';

/** The most skills one project can have (the server refuses more). */
const maxSkills = 30;

/**
 * The skills a project used (#225, #367): the chosen skills as removable tags with the count against the limit, and a
 * combobox that filters the skills list; a name that is not there yet is added without leaving the form. A new skill
 * starts as category "Other" at the lowest level; the Skills screen is where to change that. A name that matches an
 * existing skill (letters and spaces ignored) picks it.
 */
export function ProjectSkillPicker({
  value,
  onChange,
  error,
}: {
  value: number[];
  onChange: (ids: number[]) => void;
  /** The server's message about the field, shown under the picker. */
  error?: ReactNode;
}) {
  const { rows: skills } = useListQuery(skillList);
  const refresh = useRefreshList(skillList.path);
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState(false);

  const tags = value.flatMap((id) => {
    const skill = skills?.find((row) => row.id === id);
    return skill ? [{ key: id, label: skill.name }] : [];
  });
  const options = (skills ?? [])
    .filter((skill) => !value.includes(skill.id))
    .map((skill) => skill.name);

  async function add(text: string, picked: boolean) {
    const wanted = text.trim();
    if (wanted === '') {
      setNote('Enter a skill name first.');
      return;
    }
    if (value.length >= maxSkills) {
      setNote(`A project can have up to ${maxSkills} skills.`);
      return;
    }
    const known = skills?.find((skill) => skill.name.trim().toLowerCase() === wanted.toLowerCase());
    if (known) {
      if (value.includes(known.id)) {
        setNote(`${known.name} is already added.`);
      } else {
        onChange([...value, known.id]);
        setNote(picked ? '' : `${known.name} is already in your skills list, so it is added.`);
      }
      return;
    }
    setAdding(true);
    try {
      const { skill } = await skillApi.create({
        name: wanted,
        category: 'other',
        proficiency: 1,
        memo: '',
      });
      await refresh();
      onChange([...value, skill.id]);
      setNote(`${skill.name} was added to your skills list as Other, level 1.`);
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Could not add the skill.');
    } finally {
      setAdding(false);
    }
  }

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1 text-body-sm font-medium">Skills used</legend>
      <p className="text-caption break-keep text-muted-foreground">
        Pick the skills from your list that this project used, or type a new one. Up to {maxSkills}.
      </p>
      <TagInput
        id="project-skill-input"
        label="Add a skill"
        addLabel="Add skill"
        listLabel="Matching skills"
        tags={tags}
        onRemove={(id) => onChange(value.filter((picked) => picked !== id))}
        options={options}
        onSubmit={(text, picked) => void add(text, picked)}
        max={maxSkills}
        busy={adding}
      />
      <p role="status" className="text-caption break-keep text-muted-foreground">
        {note}
      </p>
      {error}
    </fieldset>
  );
}
