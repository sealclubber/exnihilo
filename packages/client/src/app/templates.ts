/** The new-world form, read once from the server and shared by the screens that name templates. */
import { useEffect, useState } from 'react';
import type { WorldOptionsForm } from '@worldsim/core';
import { fetchWorldOptionsForm } from '../api.ts';

let asked: Promise<WorldOptionsForm> | undefined;

export function worldOptionsForm(): Promise<WorldOptionsForm> {
  asked ??= fetchWorldOptionsForm().catch((error: unknown) => {
    asked = undefined;
    throw error;
  });
  return asked;
}

/** The form, once it has come. */
export function useWorldOptionsForm(): { form: WorldOptionsForm | undefined; error: string | undefined } {
  const [state, setState] = useState<{ form: WorldOptionsForm | undefined; error: string | undefined }>({ form: undefined, error: undefined });
  useEffect(() => {
    let live = true;
    worldOptionsForm().then(
      (form) => live && setState({ form, error: undefined }),
      (error: Error) => live && setState({ form: undefined, error: error.message }),
    );
    return () => {
      live = false;
    };
  }, []);
  return state;
}

/** A template's name by its ID; the ID itself until the form has come. */
export function useTemplateNames(): (id: string) => string {
  const { form } = useWorldOptionsForm();
  return (id) => form?.templates.find((template) => template.id === id)?.name ?? id;
}
