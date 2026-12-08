import { useState } from 'react';
import type { Vehicle } from '@/types';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllRows } from '@/utils/fetch-all-rows';
import { toast } from 'sonner';
import { useOrganizationAwareQuery } from '@/hooks/useOrganizationAwareQuery';

export interface VehicleDependencies {
    invoices: number;
    estimates: number;
    tasks: number;
    total: number;
}


export const useVehicles = () => {
    const [vehicles, setVehicles] = useState<Vehicle[]>([]);
    const { applyOrganizationFilter } = useOrganizationAwareQuery();

    const addVehicle = async (vehicle: Vehicle): Promise<Vehicle | null> => {
        try {
            const { data, error } = await supabase.from('vehicles').insert({
                customer_id: vehicle.customer_id,
                make: vehicle.make,
                model: vehicle.model,
                year: vehicle.year,
                license_plate: vehicle.license_plate,
                vin: vehicle.vin,
                color: vehicle.color
                // organization_id will be set automatically by database trigger
            }).select();
            
            if (error) {
                console.error('Error adding vehicle:', error);
                toast.error('Failed to add vehicle');
                throw error;
            }
            
            if (data && data.length > 0) {
                const result = data[0] as Vehicle;
                setVehicles((prev) => [...prev, result]);
                return result;
            }
            return null;
        } catch (error) {
            console.error('Error adding vehicle:', error);
            toast.error('Failed to add vehicle');
            throw error;
        }
    };

    // Counts records that reference a vehicle, so the UI can block a delete
    // that would otherwise destroy billing or job history.
    const getVehicleDependencies = async (id: string): Promise<VehicleDependencies> => {
        const emptyResult: VehicleDependencies = { invoices: 0, estimates: 0, tasks: 0, total: 0 };
        if (!id) return emptyResult;

        try {
            const [invoiceResult, taskResult] = await Promise.all([
                supabase
                    .from('invoices')
                    .select('id, status', { count: 'exact' })
                    .eq('vehicle_id', id),
                supabase
                    .from('tasks')
                    .select('id', { count: 'exact', head: true })
                    .eq('vehicle_id', id),
            ]);

            if (invoiceResult.error) throw invoiceResult.error;
            if (taskResult.error) throw taskResult.error;

            const invoiceRows = invoiceResult.data || [];
            const estimates = invoiceRows.filter((row: any) => row.status === 'estimate').length;
            const invoices = invoiceRows.length - estimates;
            const tasks = taskResult.count || 0;

            return {
                invoices,
                estimates,
                tasks,
                total: invoices + estimates + tasks,
            };
        } catch (error) {
            console.error('Error checking vehicle dependencies:', error);
            throw error;
        }
    };

    const removeVehicle = async (id: string) => {
        try {
            const { error } = await supabase.from('vehicles').delete().eq('id', id);
            if (error) {
                console.error('Error removing vehicle:', error);
                // Foreign key violation: the vehicle still has linked records
                if (error.code === '23503') {
                    toast.error('This vehicle has invoices or jobs linked to it and cannot be deleted.');
                } else {
                    toast.error('Failed to delete vehicle');
                }
                throw error;
            }
            setVehicles((prev) => prev.filter((item) => item.id !== id));
            toast.success('Vehicle deleted successfully');
        } catch (error) {
            console.error('Error removing vehicle:', error);
            throw error;
        }
    };


    const updateVehicle = async (id: string, updates: Partial<Vehicle>) => {
        try {
            const { data, error } = await supabase
                .from('vehicles')
                .update({
                    ...updates,
                    year: updates.year
                } as any)
                .eq('id', id)
                .select();

            if (error) {
                console.error('Error updating vehicle:', error);
                toast.error('Failed to update vehicle');
                throw error;
            }

            if (data && data.length > 0) {
                const result = data[0] as Vehicle;
                setVehicles((prev) => prev.map((item) => item.id === id ? result : item));
                toast.success('Vehicle updated successfully');
            }
        } catch (error) {
            console.error('Error updating vehicle:', error);
            toast.error('Failed to update vehicle');
            throw error;
        }
    };

    const getVehiclesByCustomerId = async (customerId: string): Promise<Vehicle[]> => {
        try {
            console.log("Fetching vehicles for customer:", customerId);
            const query = supabase
                .from('vehicles')
                .select('*')
                .eq('customer_id', customerId)
                .order('created_at', { ascending: false });
            const { data, error } = await applyOrganizationFilter(query);

            
            if (error) {
                console.error('Error fetching vehicles:', error);
                toast.error('Failed to load vehicles');
                return [];
            }
            
            const mappedVehicles = (data || []).map(v => ({
                id: v.id,
                customer_id: v.customer_id,
                make: v.make,
                model: v.model,
                year: v.year,
                license_plate: v.license_plate,
                vin: v.vin,
                color: v.color,
                organization_id: v.organization_id
            }));
            
            console.log("Vehicles fetched from database:", mappedVehicles);
            return mappedVehicles;
        } catch (error) {
            console.error('Error fetching vehicles:', error);
            toast.error('Failed to load vehicles');
            return [];
        }
    };

    // Batch version of getVehiclesByCustomerId: one request for many customers,
    // returning the same mapped shape grouped by customer id.
    const getVehiclesByCustomerIds = async (customerIds: string[]): Promise<Record<string, Vehicle[]>> => {
        const ids = Array.from(new Set((customerIds || []).filter(Boolean)));
        if (ids.length === 0) return {};

        try {
            const query = supabase
                .from('vehicles')
                .select('*')
                .in('customer_id', ids)
                .order('created_at', { ascending: false });
            const { data, error } = await applyOrganizationFilter(query);

            if (error) {
                console.error('Error fetching vehicles:', error);
                toast.error('Failed to load vehicles');
                return {};
            }

            const grouped: Record<string, Vehicle[]> = {};
            (data || []).forEach((v: any) => {
                const mapped: Vehicle = {
                    id: v.id,
                    customer_id: v.customer_id,
                    make: v.make,
                    model: v.model,
                    year: v.year,
                    license_plate: v.license_plate,
                    vin: v.vin,
                    color: v.color,
                    organization_id: v.organization_id
                } as Vehicle;
                if (!grouped[v.customer_id]) grouped[v.customer_id] = [];
                grouped[v.customer_id].push(mapped);
            });
            return grouped;
        } catch (error) {
            console.error('Error fetching vehicles:', error);
            toast.error('Failed to load vehicles');
            return {};
        }
    };

    // Server-side vehicle search (per customer) for large vehicle lists
    const searchVehicles = async (customerId: string, term: string, limit: number = 20): Promise<Vehicle[]> => {
        const trimmed = (term || '').trim().replace(/[%,()]/g, ' ').trim();
        if (!customerId || !trimmed) return [];

        try {
            const query = supabase
                .from('vehicles')
                .select('*')
                .eq('customer_id', customerId)
                .or(`make.ilike.%${trimmed}%,model.ilike.%${trimmed}%,license_plate.ilike.%${trimmed}%`)
                .order('created_at', { ascending: false })
                .limit(limit);
            const { data, error } = await applyOrganizationFilter(query);

            if (error) {
                console.error('Error searching vehicles:', error);
                return [];
            }
            return (data || []) as Vehicle[];
        } catch (error) {
            console.error('Error searching vehicles:', error);
            return [];
        }
    };

    const getVehicleById = (id: string) => vehicles.find(vehicle => vehicle.id === id) || null;


    const loadVehicles = async () => {
        try {
            const { data: vehiclesData, error: vehiclesError } = await fetchAllRows(
                () => applyOrganizationFilter(supabase.from('vehicles').select('*'))
            );
            if (vehiclesError) {
                console.error('Error fetching vehicles:', vehiclesError);
                toast.error('Failed to load vehicles');
            } else {
                const mappedVehicles = (vehiclesData || []).map(v => ({
                    ...v,
                    year: v.year,
                    organization_id: v.organization_id
                }));
                setVehicles(mappedVehicles as Vehicle[]);
            }
        } catch (error) {
            console.error('Error fetching vehicles:', error);
            toast.error('Failed to load vehicles');
        }
    };

    return {
        vehicles,
        setVehicles,
        addVehicle,
        removeVehicle,
        updateVehicle,
        getVehicleDependencies,
        getVehiclesByCustomerId,
        getVehiclesByCustomerIds,
        searchVehicles,
        getVehicleById,

        loadVehicles
    };
};