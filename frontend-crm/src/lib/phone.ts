/** "+5511912345678" → "+55 11 91234-5678". Números de outros países ficam como estão. */
export function formatPhone(phone: string): string {
  return phone.replace(/^\+?55(\d{2})(\d{4,5})(\d{4})$/, "+55 $1 $2-$3");
}
