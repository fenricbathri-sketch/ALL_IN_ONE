import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { X } from 'lucide-react';
import { PersonPicker } from './people/PersonPicker';
import { Batch, BatchType, ClassStatus, Syllabus, WeekdayThemeConfig } from '../types';
import { to12Hour, to24Hour, calculateEndTime, classTimesError } from '../lib/dateUtils';
import { ClassTopic, Curriculum, classTopicsOf, fetchClassTopics, fetchCurriculum, topicPayload, topicSummary } from '../lib/curriculum';
import { CLASS_GROUPS, ClassChange, classAsSaved } from '../lib/classSave';
import { changedFields, Opened, same, startFrom } from '../lib/formChanges';
import { listStudentNames } from '../lib/students';
import { StudentIndex, buildStudentIndex, splitStudentNames, tidyClassName } from '../lib/studentNames';
import { ClassStudentsField } from './classForm/ClassStudentsField';
import { ApiError, apiFetch } from '../lib/api';
import type { PersonOption } from '../features/people/api';
import { FormConflict } from './FormConflict';
import { TopicPicker } from './classForm/TopicPicker';
import { Overlay, useDialogFocus } from './ui';
import { useLeaveForm } from '../lib/useLeaveForm';

/** What the form hands back on save: the class fields plus its "Syllabus Covered" topics. */
export type BatchFormData = Omit<Batch, 'id' | 'user_id' | 'created_at' | 'updated_at'> & {
  id?: string;
  topics: ClassTopic[];
  /** An edited class: only what was changed here, for updateClass (lib/storage.ts). The other fields are never written back. */
  change?: ClassChange;
};

/** A student linked to a class log, with the name kept there. */
interface ClassLink { student_id: string; typed_name: string | null }
type Picked = Map<string, { name: string; level: number | null }>;

/** The students of a saved class: the linked ones and, for an older log, the typed names matched to the Students list; the rest stays as typed. */
function studentsOf(links: ClassLink[], className: string, index: StudentIndex | null) {
  const parsed = splitStudentNames(className, index);
  const picked: Picked = new Map(links.map((l) => [l.student_id, { name: l.typed_name || '', level: null }]));
  parsed.forEach((p) => p.student && !picked.has(p.student.id) && picked.set(p.student.id, { name: p.student.full_name, level: p.student.level }));
  const linkedNames = new Set([...picked.values()].map((v) => v.name.toLowerCase()));
  return { ids: [...picked.keys()], picked, others: parsed.filter((p) => !p.student && !linkedNames.has(p.name.toLowerCase())).map((p) => p.typed || p.name) };
}

/** Somebody else changed the same fields: their values, and the names behind the ids. */
interface Theirs { current: Partial<Batch> & { topics?: unknown }; students?: ClassLink[]; topics?: any[] }
const LABELS = {
  work_date: 'Date', class_type: 'Batch type', start_time: 'Start time', end_time: 'End time', class_name: 'Students', student_ids: 'Students',
  topics: 'Syllabus covered', homework: 'Homework', syllabus_id: 'Syllabus document', class_status: 'Status',
};

interface BatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (batchData: BatchFormData) => Promise<void>;
  editingBatch?: Batch | null;
  workDate: string;
  theme: WeekdayThemeConfig;
  /** The class owner's syllabuses, offered as an optional link. */
  syllabuses?: Syllabus[];
  /** Shown in the header when an admin edits another coach's class. */
  coachName?: string;
  /** Admin scheduling: choose the instructor (active coaches only). */
  instructor?: { options: { id: string; label: string }[]; value: string; onChange: (id: string) => void };
  /** Admin scheduling: allow picking the class date. */
  allowDateChange?: boolean;
}

export const BatchModal: React.FC<BatchModalProps> = ({
  isOpen,
  onClose,
  onSave,
  editingBatch,
  workDate,
  theme,
  syllabuses = [],
  coachName,
  instructor,
  allowDateChange,
}) => {
  const [classDate, setClassDate] = useState<string>(workDate);
  const [classType, setClassType] = useState<BatchType>('general');
  const [startTime24, setStartTime24] = useState<string>('06:00');
  const [endTime24, setEndTime24] = useState<string>('07:00');
  const [className, setClassName] = useState<string>('');
  const [topics, setTopics] = useState<ClassTopic[]>([]);
  const [topicsReady, setTopicsReady] = useState<boolean>(true);
  const [curriculum, setCurriculum] = useState<Curriculum | null>(null);
  const [curriculumError, setCurriculumError] = useState<string>('');
  const [studentIndex, setStudentIndex] = useState<StudentIndex | null>(null);
  const [homework, setHomework] = useState<string>('');
  const [syllabusId, setSyllabusId] = useState<string>('');
  const [classStatus, setClassStatus] = useState<ClassStatus>('scheduled');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string>('');
  /** Something was typed, picked or clicked in the form (not what the form filled in itself while it was loading). */
  const touched = useRef(false);
  // Requirement 3: students by ID; names kept as typed (old logs, demo trial students); the text is rebuilt only when changed
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [picked, setPicked] = useState<Picked>(new Map());
  const [others, setOthers] = useState<string[]>([]);
  const [namesDirty, setNamesDirty] = useState(false);
  /** The linked students of the class being edited; null = still loading, 'failed' = not known. */
  const [links, setLinks] = useState<ClassLink[] | 'failed' | null>(null);
  const linksReady = !editingBatch || links !== null;
  const filled = useRef<typeof links>(null);
  // Two people, one class: what an edited class was when the form got it. Only what was changed here is sent (lib/formChanges.ts).
  const [opened, setOpened] = useState<Opened | null>(null);
  const [theirs, setTheirs] = useState<Theirs | null>(null);
  const conflictRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (theirs) conflictRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [theirs]);
  // Manual test 2026-11-23 ("batch not adding"): a refusal was shown only at the TOP of this long form, out of sight
  // of the Add button — it looked as if nothing happened. It is now shown next to the button too, and scrolled to.
  const bottomErrorRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (validationError) bottomErrorRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [validationError]);

  // APP-01: a new class gets its id once per opening of the form, so pressing Save again after a lost connection (or a
  // reply lost after the save) updates the same class and never makes a second one.
  const newClassId = useRef<string>('');
  useEffect(() => {
    if (isOpen && !editingBatch) newClassId.current = crypto.randomUUID();
  }, [isOpen, editingBatch]);

  useEffect(() => {
    if (editingBatch) {
      setClassType(editingBatch.class_type);
      setStartTime24(to24Hour(editingBatch.start_time));
      setEndTime24(to24Hour(editingBatch.end_time));
      setClassName(editingBatch.class_name);
      setNamesDirty(false);
      setHomework(editingBatch.homework || '');
      setSyllabusId(editingBatch.syllabus_id || '');
      setClassStatus(editingBatch.class_status || 'scheduled');
      setClassDate(editingBatch.work_date);
      const { student_ids: _links, ...row } = editingBatch; // the students and the topics come from the two reads below
      setOpened({ fields: classAsSaved(row), seen: { ...row } });
    } else {
      setOpened(null);
      setClassDate(workDate);
      // Default for new batch
      setClassType('general');
      const defaultStart = '06:00';
      setStartTime24(defaultStart);
      setEndTime24(calculateEndTime(defaultStart, 60));
      setClassName('');
      setStudentIds([]);
      setPicked(new Map());
      setOthers([]);
      setNamesDirty(false);
      setHomework('');
      setSyllabusId('');
      setClassStatus('scheduled');
    }
    setValidationError('');
    setTheirs(null);
    touched.current = false;
  }, [editingBatch, isOpen, workDate]);

  // An existing class: its linked students (IDs) and, for an older log, the typed names matched to the Students list;
  // whatever does not match is kept exactly as typed.
  useEffect(() => {
    if (!isOpen || !editingBatch) return;
    let cancelled = false;
    setLinks(null);
    apiFetch<{ students: ClassLink[] }>(`/api/class-logs/${editingBatch.id}/students`)
      .then((r) => !cancelled && setLinks(r.students))
      .catch(() => !cancelled && setLinks('failed'));
    return () => {
      cancelled = true;
    };
  }, [editingBatch, isOpen]);

  // Filled when they are read, and again when the Students list arrives later, but then never over students picked meanwhile.
  useEffect(() => {
    if (!isOpen || !editingBatch || !links || (namesDirty && filled.current === links)) return;
    filled.current = links;
    const s = studentsOf(links === 'failed' ? [] : links, className, studentIndex);
    setStudentIds(s.ids);
    setPicked(s.picked);
    setOthers(s.others);
    setNamesDirty(false);
    // An older log: its matched students count as changed, so any Save links them. When the links could not be read, they are only sent
    // after a change here, and the database then asks, because it never was "nothing".
    const now = links === 'failed' ? { student_ids: s.ids } : { student_ids: links.map((l) => l.student_id) };
    setOpened((o) => o && startFrom(o, classAsSaved(now), links === 'failed' ? { student_ids: null } : now));
  }, [links, studentIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  // The latest official curriculum and the Students list (always fetched fresh when the form opens).
  const loadCurriculum = useCallback(() => {
    setCurriculumError('');
    setCurriculum(null);
    fetchCurriculum()
      .then(setCurriculum)
      .catch((err) => setCurriculumError(err?.message || 'Could not load the curriculum.'));
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    loadCurriculum();
    let cancelled = false;
    listStudentNames()
      .then((list) => !cancelled && setStudentIndex(buildStudentIndex(list)))
      .catch(() => !cancelled && setStudentIndex(null));
    return () => {
      cancelled = true;
    };
  }, [isOpen, loadCurriculum]);

  // Topics already saved on the class being edited. Older classes (before topics existed) keep
  // their typed topic as a manual entry so nothing is lost when they are saved again.
  useEffect(() => {
    if (!isOpen) return;
    if (!editingBatch) {
      setTopics([]);
      setTopicsReady(true);
      return;
    }
    let cancelled = false;
    setTopicsReady(false);
    fetchClassTopics(editingBatch.id)
      .catch(() => null)
      .then((saved) => {
        if (cancelled) return;
        const shown: ClassTopic[] = saved?.length ? saved : editingBatch.topic?.trim() ? [{ kind: 'manual', name: editingBatch.topic.trim().slice(0, 200) }] : [];
        setTopics(shown);
        // Sent only when they are changed here: an older class keeps its whole text. Not read (null) = the database asks before it replaces them.
        setOpened((o) => o && startFrom(o, { topics: topicPayload(shown) }, { topics: saved && topicPayload(saved) }));
        setTopicsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [editingBatch, isOpen]);

  // If every recognised student in this class is on the same level, open that level first.
  const suggestedLevel = useMemo(() => {
    const levels = new Set(
      [...picked.values()].map((p) => p.level).filter((l): l is number => l !== null)
        .concat(splitStudentNames(className, studentIndex).filter((p) => p.student).map((p) => p.student!.level))
    );
    return levels.size === 1 ? [...levels][0] : null;
  }, [picked, className, studentIndex]);

  // The syllabus list belongs to the selected instructor; drop a link that no longer applies.
  useEffect(() => {
    if (instructor && syllabusId && !syllabuses.some((s) => s.id === syllabusId)) setSyllabusId('');
  }, [instructor, syllabuses, syllabusId]);

  // When class type changes, adjust duration default if adding new batch
  const handleTypeChange = (newType: BatchType) => {
    setClassType(newType);
    if (!editingBatch) {
      const duration = newType === 'demo' ? 30 : 60;
      setEndTime24(calculateEndTime(startTime24, duration));
    }
  };

  const handleStartTimeChange = (val: string) => {
    setStartTime24(val);
    const duration = classType === 'demo' ? 30 : 60;
    setEndTime24(calculateEndTime(val, duration));
  };

  /** The readable name: the picked students (+ names kept as typed). An unchanged older class keeps its text exactly. */
  const nameNow = () => tidyClassName(editingBatch && !namesDirty ? className : [...studentIds.map((id) => picked.get(id)?.name).filter(Boolean), ...others].join(', '));

  /** The other person's values are known now: put into the form, or left alone. Either way the next Save is checked against them. */
  const settle = (take: boolean) => {
    if (!theirs) return;
    const { current } = theirs;
    if (take) {
      if (current.work_date !== undefined) setClassDate(current.work_date);
      if (current.class_type !== undefined) setClassType(current.class_type);
      if (current.start_time !== undefined) setStartTime24(to24Hour(current.start_time));
      if (current.end_time !== undefined) setEndTime24(to24Hour(current.end_time));
      if (current.homework !== undefined) setHomework(current.homework || '');
      if (current.class_status !== undefined) setClassStatus(current.class_status);
      if (current.syllabus_id !== undefined) setSyllabusId(current.syllabus_id || '');
      if (theirs.topics) setTopics(classTopicsOf(theirs.topics));
      if (theirs.students) { // the effect above fills the students from these two
        setClassName(current.class_name ?? nameNow());
        setLinks(theirs.students);
      }
    }
    setOpened((o) => o && startFrom(o, { ...classAsSaved(current), ...(theirs.topics ? { topics: current.topics } : {}) }, current));
    setTheirs(null);
  };

  /** Both sides of the question in words: names instead of ids, the topics as on the report. */
  const conflictBox = () => {
    if (!theirs) return null;
    const { class_name, student_ids, ...rest } = theirs.current;
    const syllabus = (id?: string | null) => (id ? syllabuses.find((s) => s.id === id)?.title || 'another document' : '');
    const names = (list: (string | null | undefined)[]) => list.filter(Boolean).join(', ');
    const shown: Record<string, unknown> = { ...rest };
    const mine: Record<string, unknown> = { work_date: classDate, class_type: classType, start_time: to12Hour(startTime24), end_time: to12Hour(endTime24), homework: classType === 'demo' ? '' : homework.trim(),
      class_status: classStatus, syllabus_id: syllabus(syllabusId), topics: topicSummary(topics) };
    if ('syllabus_id' in rest) shown.syllabus_id = syllabus(rest.syllabus_id);
    if (theirs.topics) shown.topics = topicSummary(classTopicsOf(theirs.topics));
    // of two that belong together one may be the same on both sides: only the difference is a question
    for (const k of ['start_time', 'end_time', 'class_type', 'homework']) if (same(shown[k], mine[k])) delete shown[k];
    // the name is the list of the students: one line for both, the linked students only when the name alone does not show the difference
    if (class_name !== undefined && tidyClassName(class_name) !== nameNow()) [shown.class_name, mine.class_name] = [class_name, nameNow()];
    else if (student_ids) [shown.student_ids, mine.student_ids] = [names((theirs.students || []).map((l) => l.typed_name)), names(studentIds.map((id) => picked.get(id)?.name))];
    return (
      <div ref={conflictRef}>
        <FormConflict theirs={shown} mine={mine} labels={LABELS} button={`"Update Batch"`} onTake={() => settle(true)} onKeep={() => settle(false)} />
      </div>
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || theirs) return;
    if (!linksReady) {
      setValidationError('Please wait, the class\'s students are still loading.');
      return;
    }
    const cleanName = nameNow();
    if (classType === 'general' && studentIds.length === 0 && (!editingBatch || namesDirty)) {
      setValidationError('Pick at least one student from the Students list.');
      return;
    }
    if (!cleanName) {
      setValidationError(classType === 'demo' ? 'Pick a student, or name the trial student.' : 'Pick at least one student from the Students list.');
      return;
    }
    if (cleanName.length > 200) {
      setValidationError('The Class / Student name is too long (200 characters max).');
      return;
    }
    if (!topicsReady) {
      setValidationError('Please wait, the saved topics are still loading.');
      return;
    }
    if (topics.length === 0) {
      setValidationError('Please add at least one topic in Syllabus Covered (search the curriculum or use Others).');
      return;
    }
    if (instructor && !instructor.value) {
      setValidationError('Please choose the coach (instructor) for this class.');
      return;
    }
    if (allowDateChange && !/^\d{4}-\d{2}-\d{2}$/.test(classDate)) {
      setValidationError('Please choose a valid date.');
      return;
    }

    const wrongTimes = classTimesError(startTime24, endTime24);
    // an older class with such times can still get its homework or status: the times are looked at when they are new or changed
    if (wrongTimes && !(editingBatch && to24Hour(editingBatch.start_time) === startTime24 && to24Hour(editingBatch.end_time) === endTime24)) {
      setValidationError(wrongTimes);
      return;
    }

    setValidationError('');
    setIsSubmitting(true);

    try {
      const now: Omit<Batch, 'id' | 'user_id' | 'topic' | 'created_at' | 'updated_at'> = {
        work_date: allowDateChange || editingBatch ? classDate : workDate,
        start_time: to12Hour(startTime24),
        end_time: to12Hour(endTime24),
        class_name: cleanName,
        homework: classType === 'demo' ? '' : homework.trim(),
        class_type: classType,
        class_status: classStatus,
        syllabus_id: syllabusId || null,
        student_ids: studentIds,
      };
      await onSave({
        ...now,
        id: editingBatch?.id || newClassId.current || undefined,
        topic: topicSummary(topics),
        topics,
        ...(editingBatch && opened ? { change: changedFields(opened, { ...classAsSaved(now), topics: topicPayload(topics) }, { groups: CLASS_GROUPS }) } : {}),
      });
      onClose();
    } catch (err: any) {
      if (err instanceof ApiError && err.code === 'stale' && err.details?.current) setTheirs(err.details);
      else setValidationError(err?.message || 'Failed to save batch.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const askLeave = useLeaveForm(() => touched.current, onClose);
  const leave = () => { if (!isSubmitting) void askLeave(); };
  const touch = () => { touched.current = true; };

  const boxRef = useDialogFocus(isOpen);
  if (!isOpen) return null;

  const isDemo = classType === 'demo';

  return (
    <Overlay onClose={leave} id="batch-modal-backdrop" label={editingBatch ? 'Edit Batch' : 'Add New Batch'} className="items-end sm:items-center justify-center p-0 sm:p-4">
      <div
        ref={boxRef}
        tabIndex={-1}
        id="batch-modal-container"
        className="relative outline-none w-full max-w-lg max-h-[85vh] flex flex-col rounded-t-xl sm:rounded-lg bg-surface border border-neutral-200 px-5 sm:px-6 pt-5 sm:pt-6 shadow-lg transition-colors text-neutral-900"
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between pb-3 border-b border-neutral-100">
          <div className="flex items-center gap-2.5">
            <div>
              <h3 className="text-base sm:text-lg font-semibold text-neutral-900">
                {editingBatch ? 'Edit Batch' : 'Add New Batch'}
              </h3>
              <p className="text-xs text-neutral-500">
                Date: {allowDateChange ? classDate : editingBatch ? editingBatch.work_date : workDate}
                {coachName ? ` · Coach: ${coachName}` : ''}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-md text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {validationError && (
          <div className="mt-3 p-3 rounded-md bg-danger-50 border border-danger-200 text-xs text-danger-600">
            {validationError}
          </div>
        )}

        <form onSubmit={handleSubmit} onInput={touch} onMouseDownCapture={(e) => { if ((e.target as HTMLElement).closest('button, [role="option"], label')) touch(); }} className="flex-1 min-h-0 overflow-y-auto overscroll-contain scroll-pb-20 -mx-5 sm:-mx-6 px-5 sm:px-6 pt-4 space-y-4">
          {(instructor || allowDateChange) && (
            <div className="grid grid-cols-2 gap-3">
              {instructor && (
                <div className={allowDateChange ? '' : 'col-span-2'}>
                  <label className="block text-xs font-semibold text-neutral-600 mb-1">
                    Coach / Instructor <span className="text-danger-500">*</span>
                  </label>
                  <PersonPicker id="batch-instructor" kind="coach" value={instructor.value || null} placeholder="Choose a coach"
                    exclude={[]} onChange={(id) => instructor.onChange(id || '')} />
                </div>
              )}
              {allowDateChange && (
                <div>
                  <label className="block text-xs font-semibold text-neutral-600 mb-1">Date <span className="text-danger-500">*</span></label>
                  <input
                    id="batch-date"
                    type="date"
                    required
                    value={classDate}
                    onChange={(e) => setClassDate(e.target.value)}
                    className="w-full rounded-md bg-neutral-50 border border-neutral-200 px-3 py-2 text-sm text-neutral-800 focus:outline-none focus:border-primary-600 font-mono"
                  />
                </div>
              )}
            </div>
          )}

          {/* Batch Type Switcher [ GENERAL ] / [ DEMO ] */}
          <div>
            <label className="block text-xs font-semibold text-neutral-600 mb-1.5">
              Batch Type
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-md bg-neutral-100 border border-neutral-200">
              <button
                type="button"
                id="modal-type-general"
                onClick={() => handleTypeChange('general')}
                className={`py-2 px-3 rounded text-xs font-semibold transition-colors cursor-pointer ${
                  !isDemo
                    ? 'bg-surface text-primary-600 '
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                General (1 hour)
              </button>
              <button
                type="button"
                id="modal-type-demo"
                onClick={() => handleTypeChange('demo')}
                className={`py-2 px-3 rounded text-xs font-semibold transition-colors cursor-pointer ${
                  isDemo
                    ? 'bg-primary-600 text-on-primary '
                    : 'text-neutral-600 hover:text-primary-700'
                }`}
              >
                Demo (30 min)
              </button>
            </div>
            {isDemo && (
              <p className="mt-1 text-xs text-primary-600">
                Demo batches are left out of the WhatsApp daily report and count as half a class in the grand total.
              </p>
            )}
          </div>

          {/* Time From – To */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1">
                Start Time
              </label>
              <div className="relative">
                <input
                  id="batch-start-time"
                  type="time"
                  required
                  value={startTime24}
                  onChange={(e) => handleStartTimeChange(e.target.value)}
                  className="w-full rounded-md bg-neutral-50 border border-neutral-200 px-3 py-2 text-sm text-neutral-800 focus:outline-none focus:border-primary-600 focus:bg-surface font-mono"
                />
              </div>
              <span className="text-xs text-neutral-500 mt-0.5 block">
                {to12Hour(startTime24)}
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1">
                End Time
              </label>
              <div className="relative">
                <input
                  id="batch-end-time"
                  type="time"
                  required
                  value={endTime24}
                  onChange={(e) => setEndTime24(e.target.value)}
                  className="w-full rounded-md bg-neutral-50 border border-neutral-200 px-3 py-2 text-sm text-neutral-800 focus:outline-none focus:border-primary-600 focus:bg-surface font-mono"
                />
              </div>
              <span className="text-xs text-neutral-500 mt-0.5 block">
                {to12Hour(endTime24)}
              </span>
            </div>
          </div>

          {/* Students by ID (the shared picker, requirement 3); names typed earlier stay as typed */}
          <ClassStudentsField
            ids={studentIds}
            onIds={(ids: string[], people: PersonOption[]) => {
              setStudentIds(ids);
              setPicked((old) => {
                const next = new Map<string, { name: string; level: number | null }>();
                ids.forEach((id) => {
                  const p = people.find((x) => x.id === id);
                  next.set(id, p ? { name: p.full_name, level: p.level } : old.get(id) || { name: '', level: null });
                });
                return next;
              });
              setNamesDirty(true);
            }}
            others={others}
            onOthers={(names) => (setOthers(names), setNamesDirty(true))}
            allowTyped={isDemo}
            invalid={Boolean(validationError) && studentIds.length === 0}
          />

          {/* Syllabus Covered: official curriculum topics and/or manual topics */}
          <TopicPicker
            curriculum={curriculum}
            curriculumError={curriculumError}
            onRetry={loadCurriculum}
            value={topics}
            onChange={setTopics}
            suggestedLevel={suggestedLevel}
            disabled={!topicsReady}
          />

          {/* Homework (Not required/hidden for Demo as requested in prompt) */}
          {!isDemo && (
            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1">
                Homework
              </label>
              <textarea
                id="batch-homework"
                rows={3}
                placeholder="e.g. Zugzwang (5) – All Sections"
                value={homework}
                onChange={(e) => setHomework(e.target.value)}
                className="w-full rounded-md bg-neutral-50 border border-neutral-200 px-3.5 py-2 text-sm text-neutral-900 focus:outline-none focus:border-primary-600 focus:bg-surface placeholder:text-neutral-400 resize-none"
              />
            </div>
          )}

          {/* Optional syllabus link + class status (multi-coach additions) */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1">Syllabus document (optional)</label>
              <select
                id="batch-syllabus"
                value={syllabusId}
                onChange={(e) => setSyllabusId(e.target.value)}
                className="w-full rounded-md bg-neutral-50 border border-neutral-200 px-3 py-2 text-sm text-neutral-800 focus:outline-none focus:border-primary-600"
              >
                <option value="">— None —</option>
                {syllabuses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1">Status</label>
              <select
                id="batch-status"
                value={classStatus}
                onChange={(e) => setClassStatus(e.target.value as ClassStatus)}
                className="w-full rounded-md bg-neutral-50 border border-neutral-200 px-3 py-2 text-sm text-neutral-800 focus:outline-none focus:border-primary-600"
              >
                <option value="scheduled">Scheduled</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          {validationError && (
            <div ref={bottomErrorRef} role="alert" className="p-3 rounded-md bg-danger-50 border border-danger-200 text-xs text-danger-600">
              {validationError}
            </div>
          )}
          {conflictBox()}

          {/* Action Buttons */}
          <div className="sticky bottom-0 -mx-5 sm:-mx-6 px-5 sm:px-6 py-3 bg-surface border-t border-neutral-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-xs font-semibold text-neutral-600 hover:text-neutral-900 bg-neutral-100 hover:bg-neutral-200 transition-colors"
            >
              Cancel
            </button>
            <button
              id="save-batch-submit-btn"
              type="submit"
              disabled={isSubmitting || theirs !== null}
              className={`px-5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                isDemo
                  ? 'bg-primary-600 hover:bg-primary-700 text-on-primary '
                  : 'bg-primary-600 hover:bg-primary-700 text-on-primary '
              }`}
            >
              {isSubmitting ? 'Saving...' : editingBatch ? 'Update Batch' : 'Add Batch'}
            </button>
          </div>
        </form>
      </div>
    </Overlay>
  );
};
