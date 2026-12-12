/**
 * Funciones en prueba: solo se activan en los paneles de esta lista.
 * Agregar un evento aquí NO cambia ningún otro panel.
 */

/** Tutorial con voz: en todos los paneles Eterna (cada uno en su versión, X pases o nombres asignados).
 *  Para quitárselo a un evento, agrega su slug a SIN_TUTORIAL. */
const SIN_TUTORIAL: string[] = []

export const conTutorial = (urlBoda: string) => !SIN_TUTORIAL.some(s => urlBoda.includes(s))
