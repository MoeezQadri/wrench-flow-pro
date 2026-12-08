import { z } from 'zod';

export const partSchema = z.object({
  name: z.string().trim().min(1, { message: 'Name is required' }),
  price: z.coerce.number().min(0, { message: 'Price cannot be negative' }),
  cost: z.coerce.number().min(0, { message: 'Cost cannot be negative' }),
  quantity: z.coerce.number().min(0, { message: 'Quantity cannot be negative' }),
  description: z.string().optional(),
  vendorId: z.string().optional(),
  partNumber: z.string().optional(),
  invoiceIds: z.array(z.string()).optional(),
  assignmentQuantity: z.coerce.number().positive({ message: 'Assignment quantity must be greater than 0' }).default(1),
});

export type PartFormValues = z.infer<typeof partSchema>;
