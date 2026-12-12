/**
 * Funciones en prueba: solo se activan en los paneles de esta lista.
 * Agregar un evento aquí NO cambia ningún otro panel.
 */

/** Tutorial con voz (X pases y nombres asignados): por ahora solo en los demos */
const TUTORIAL = ['demo-pases-elysium', 'demo-nombres-elysium']

export const conTutorial = (urlBoda: string) => TUTORIAL.some(s => urlBoda.includes(s))
