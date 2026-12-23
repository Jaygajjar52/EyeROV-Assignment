import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as equipmentApi from '../api/equipment';
import { ApiError } from '../api/problem';
import { makeEquipment, makePage, TYPES } from '../test/fixtures';
import { renderApp } from '../test/renderApp';

vi.mock('../api/equipment', () => ({
  listEquipmentTypes: vi.fn(),
  listEquipment: vi.fn(),
  getEquipment: vi.fn(),
  createEquipment: vi.fn(),
  updateEquipment: vi.fn(),
  deleteEquipment: vi.fn(),
  listEquipmentHistory: vi.fn(),
}));

const equipmentMock = vi.mocked(equipmentApi);

const falcon = makeEquipment({
  id: 1,
  name: 'Falcon ROV',
  typeId: 4,
  typeName: 'ROV',
  status: 'AVAILABLE',
  version: 0,
});
const triton = makeEquipment({
  id: 2,
  name: 'Triton AUV',
  typeId: 1,
  typeName: 'AUV',
  status: 'IN_USE',
  version: 2,
});

describe('EquipmentListPage', () => {
  beforeEach(() => {
    equipmentMock.listEquipmentTypes.mockResolvedValue(TYPES);
    equipmentMock.listEquipment.mockResolvedValue(makePage([falcon, triton], { totalElements: 2 }));
  });

  it('loads and renders the first page of equipment', async () => {
    renderApp({ initialEntries: ['/equipment'] });

    expect(await screen.findByRole('link', { name: 'Falcon ROV' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Triton AUV' })).toBeInTheDocument();
    expect(screen.getByText('2 items')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('In Use')).toBeInTheDocument();
    expect(equipmentMock.listEquipment).toHaveBeenCalledTimes(1);
    expect(equipmentMock.listEquipment).toHaveBeenCalledWith(
      { page: 0, size: 10, status: undefined, typeId: undefined, q: undefined },
      expect.anything(),
    );
  });

  it('updates the query for debounced search, filters, and clearing filters', async () => {
    const { user } = renderApp({ initialEntries: ['/equipment?page=2'] });

    await screen.findByRole('link', { name: 'Falcon ROV' });
    expect(equipmentMock.listEquipment).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2 }),
      expect.anything(),
    );

    const search = screen.getByLabelText('Search');
    await user.type(search, 'falcon');
    await waitFor(
      () => {
        expect(equipmentMock.listEquipment).toHaveBeenLastCalledWith(
          expect.objectContaining({ page: 0, q: 'falcon' }),
          expect.anything(),
        );
      },
      { timeout: 2000 },
    );
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeEnabled();

    await user.selectOptions(screen.getByLabelText('Status'), 'IN_USE');
    await waitFor(() => {
      expect(equipmentMock.listEquipment).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 0, q: 'falcon', status: 'IN_USE' }),
        expect.anything(),
      );
    });

    await user.selectOptions(screen.getByLabelText('Type'), '4');
    await waitFor(() => {
      expect(equipmentMock.listEquipment).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 0, q: 'falcon', status: 'IN_USE', typeId: 4 }),
        expect.anything(),
      );
    });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => {
      expect(equipmentMock.listEquipment).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 0, q: undefined, status: undefined, typeId: undefined }),
        expect.anything(),
      );
    });
    expect(screen.getByLabelText('Search')).toHaveValue('');
    expect(screen.getByLabelText('Status')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeDisabled();
  });

  it('shows the empty-filter state with a clear action when nothing matches', async () => {
    equipmentMock.listEquipment.mockResolvedValue(makePage([], { totalElements: 0 }));
    const { user } = renderApp({ initialEntries: ['/equipment?q=missing'] });

    expect(await screen.findByText('No matching equipment')).toBeInTheDocument();
    const emptyState = screen.getByText('No matching equipment').closest('.empty-state');
    expect(emptyState).not.toBeNull();
    await user.click(within(emptyState as HTMLElement).getByRole('button', { name: 'Clear filters' }));

    await waitFor(() => {
      expect(equipmentMock.listEquipment).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 0, q: undefined }),
        expect.anything(),
      );
    });
  });

  it('moves to the next page and requests it from the API', async () => {
    const pageOne = makeEquipment({ id: 11, name: 'Page Two ROV' });
    equipmentMock.listEquipment.mockImplementation((params) =>
      Promise.resolve(
        params.page === 1
          ? makePage([pageOne], {
              page: 1,
              size: 10,
              totalElements: 11,
              totalPages: 2,
              first: false,
              last: true,
            })
          : makePage([falcon], {
              page: 0,
              size: 10,
              totalElements: 11,
              totalPages: 2,
              first: true,
              last: false,
            }),
      ),
    );
    const { user } = renderApp({ initialEntries: ['/equipment'] });

    await screen.findByRole('link', { name: 'Falcon ROV' });
    await user.click(screen.getByRole('button', { name: 'Next page' }));

    expect(await screen.findByRole('link', { name: 'Page Two ROV' })).toBeInTheDocument();
    expect(equipmentMock.listEquipment).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1 }),
      expect.anything(),
    );
    expect(screen.getByText('Page 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  it('validates and submits the create form, then refreshes the list', async () => {
    const created = makeEquipment({
      id: 9,
      name: 'New ROV',
      typeId: 4,
      typeName: 'ROV',
      status: 'MAINTENANCE',
      version: 0,
    });
    equipmentMock.createEquipment.mockResolvedValue(created);
    equipmentMock.listEquipment
      .mockResolvedValueOnce(makePage([falcon], { totalElements: 1 }))
      .mockResolvedValue(makePage([created, falcon], { totalElements: 2 }));
    const { user } = renderApp({ initialEntries: ['/equipment'] });

    await screen.findByRole('link', { name: 'Falcon ROV' });
    await user.click(screen.getByRole('button', { name: 'Add equipment' }));

    const dialog = await screen.findByRole('dialog', { name: 'Add equipment' });
    await user.click(within(dialog).getByRole('button', { name: 'Create equipment' }));
    expect(within(dialog).getByText('Name is required.')).toBeInTheDocument();
    expect(within(dialog).getByText('Equipment type is required.')).toBeInTheDocument();
    expect(equipmentMock.createEquipment).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText(/^Name/), 'New ROV');
    await user.selectOptions(within(dialog).getByLabelText(/^Type/), '4');
    await user.selectOptions(within(dialog).getByLabelText(/^Status/), 'MAINTENANCE');
    await user.click(within(dialog).getByRole('button', { name: 'Create equipment' }));

    await waitFor(() => {
      expect(equipmentMock.createEquipment).toHaveBeenCalledWith({
        name: 'New ROV',
        typeId: 4,
        status: 'MAINTENANCE',
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Created “New ROV”.')).toBeInTheDocument();
    await waitFor(() => {
      expect(equipmentMock.listEquipment).toHaveBeenCalledTimes(2);
    });
    expect(equipmentMock.listEquipment).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 0, q: undefined, status: undefined, typeId: undefined }),
      expect.anything(),
    );
  });

  it('handles an edit conflict by reloading the latest version before saving again', async () => {
    const latest = makeEquipment({
      id: 1,
      name: 'Falcon ROV',
      typeId: 4,
      typeName: 'ROV',
      status: 'MAINTENANCE',
      version: 1,
    });
    const saved = makeEquipment({ ...latest, version: 2 });
    equipmentMock.updateEquipment
      .mockRejectedValueOnce(
        new ApiError({
          status: 409,
          type: 'urn:eyerov:problem:conflict',
          title: 'Conflict',
          detail: 'Equipment was modified by another request. Refresh and try again.',
        }),
      )
      .mockResolvedValueOnce(saved);
    equipmentMock.getEquipment.mockResolvedValue(latest);
    const { user } = renderApp({ initialEntries: ['/equipment'] });

    await screen.findByRole('link', { name: 'Falcon ROV' });
    await user.click(screen.getByRole('button', { name: 'Edit Falcon ROV' }));

    const dialog = await screen.findByRole('dialog', { name: 'Edit equipment' });
    const nameInput = within(dialog).getByLabelText(/^Name/);
    const statusSelect = within(dialog).getByLabelText(/^Status/);
    expect(nameInput).toHaveValue('Falcon ROV');

    await user.clear(nameInput);
    await user.type(nameInput, 'Falcon ROV Mk II');
    await user.selectOptions(statusSelect, 'IN_USE');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(await within(dialog).findByText('Save conflict')).toBeInTheDocument();
    expect(
      within(dialog).getByText('Equipment was modified by another request. Refresh and try again.'),
    ).toBeInTheDocument();
    expect(equipmentMock.updateEquipment).toHaveBeenCalledWith(1, {
      name: 'Falcon ROV Mk II',
      typeId: 4,
      status: 'IN_USE',
      version: 0,
    });

    await user.click(within(dialog).getByRole('button', { name: 'Reload latest' }));

    expect(
      await within(dialog).findByText(/Loaded the latest version \(v1\)/),
    ).toBeInTheDocument();
    expect(equipmentMock.getEquipment).toHaveBeenCalledWith(1);
    expect(nameInput).toHaveValue('Falcon ROV');
    expect(statusSelect).toHaveValue('MAINTENANCE');
    expect(within(dialog).queryByText('Save conflict')).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(equipmentMock.updateEquipment).toHaveBeenLastCalledWith(1, {
        name: 'Falcon ROV',
        typeId: 4,
        status: 'MAINTENANCE',
        version: 1,
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Updated “Falcon ROV”.')).toBeInTheDocument();
  });

  it('shows delete conflicts and deletes only after reloading or retrying', async () => {
    equipmentMock.deleteEquipment
      .mockRejectedValueOnce(
        new ApiError({
          status: 409,
          type: 'urn:eyerov:problem:conflict',
          title: 'Conflict',
          detail: 'Equipment was modified by another request. Refresh and try again.',
        }),
      )
      .mockResolvedValueOnce(undefined);
    const { user } = renderApp({ initialEntries: ['/equipment'] });

    await screen.findByRole('link', { name: 'Falcon ROV' });
    await user.click(screen.getByRole('button', { name: 'Delete Falcon ROV' }));

    let dialog = await screen.findByRole('dialog', { name: 'Delete equipment?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete equipment' }));

    expect(
      await within(dialog).findByText(
        'This equipment changed since it was loaded. Reload the latest data before deleting it again.',
      ),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload latest' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(equipmentMock.deleteEquipment).toHaveBeenCalledWith(1, 0);

    await user.click(screen.getByRole('button', { name: 'Delete Falcon ROV' }));
    dialog = await screen.findByRole('dialog', { name: 'Delete equipment?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete equipment' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(equipmentMock.deleteEquipment).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('Deleted “Falcon ROV”.')).toBeInTheDocument();
  });
});
