import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as equipmentApi from '../api/equipment';
import { ApiError } from '../api/problem';
import { makeEquipment, makeHistoryEntry, makePage, TYPES } from '../test/fixtures';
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
  status: 'MAINTENANCE',
  version: 2,
  createdAt: '2026-12-18T09:30:00Z',
  updatedAt: '2026-12-21T14:15:00Z',
});

const historyEntries = [
  makeHistoryEntry({
    id: 2,
    previousStatus: 'AVAILABLE',
    newStatus: 'MAINTENANCE',
    changedBy: 'admin',
    changedAt: '2026-12-21T14:15:00Z',
  }),
  makeHistoryEntry({
    id: 1,
    previousStatus: null,
    newStatus: 'AVAILABLE',
    changedBy: 'admin',
    changedAt: '2026-12-18T09:30:00Z',
  }),
];

function makeHistoryItems(count: number, startId: number) {
  return Array.from({ length: count }, (_, index) => {
    const id = startId - index;
    return makeHistoryEntry({
      id,
      previousStatus: id % 2 === 0 ? 'AVAILABLE' : 'IN_USE',
      newStatus: id % 2 === 0 ? 'IN_USE' : 'AVAILABLE',
    });
  });
}

describe('EquipmentDetailPage', () => {
  beforeEach(() => {
    equipmentMock.listEquipmentTypes.mockResolvedValue(TYPES);
    equipmentMock.listEquipment.mockResolvedValue(makePage([falcon], { totalElements: 1 }));
    equipmentMock.getEquipment.mockResolvedValue(falcon);
    equipmentMock.listEquipmentHistory.mockResolvedValue(
      makePage(historyEntries, { totalElements: 2 }),
    );
  });

  it('loads the equipment details and its status history', async () => {
    renderApp({ initialEntries: ['/equipment/1'] });

    expect(
      await screen.findByRole('heading', { name: 'Falcon ROV', level: 1 }),
    ).toBeInTheDocument();
    expect(equipmentMock.getEquipment).toHaveBeenCalledWith(1, expect.anything());
    expect(equipmentMock.listEquipmentHistory).toHaveBeenCalledWith(
      1,
      0,
      10,
      expect.anything(),
    );

    expect(await screen.findByText('2 entries recorded')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('Created as')).toBeInTheDocument();
    expect(screen.getByText('Version 2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to equipment' })).toHaveAttribute(
      'href',
      '/equipment',
    );
  });

  it('shows a not-found state for invalid ids without calling the API', async () => {
    renderApp({ initialEntries: ['/equipment/abc'] });

    expect(
      await screen.findByRole('heading', { name: 'Equipment not found' }),
    ).toBeInTheDocument();
    expect(equipmentMock.getEquipment).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Back to equipment' })).toHaveAttribute(
      'href',
      '/equipment',
    );
  });

  it('shows the not-found state when the equipment returns 404', async () => {
    equipmentMock.getEquipment.mockRejectedValue(
      new ApiError({
        status: 404,
        type: 'urn:eyerov:problem:not-found',
        title: 'Not Found',
        detail: 'Equipment 99 was not found.',
      }),
    );
    renderApp({ initialEntries: ['/equipment/99'] });

    expect(
      await screen.findByRole('heading', { name: 'Equipment not found' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Falcon ROV' })).not.toBeInTheDocument();
  });

  it('locks the status of retired equipment when editing and refreshes after saving', async () => {
    const retired = makeEquipment({
      ...falcon,
      status: 'RETIRED',
      version: 3,
    });
    const saved = makeEquipment({
      ...retired,
      name: 'Falcon ROV Archive',
      version: 4,
    });
    equipmentMock.getEquipment.mockReset();
    equipmentMock.getEquipment.mockResolvedValueOnce(retired).mockResolvedValue(saved);
    equipmentMock.updateEquipment.mockResolvedValue(saved);
    const { user } = renderApp({ initialEntries: ['/equipment/1'] });

    expect(
      await screen.findByRole('heading', { name: 'Falcon ROV', level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Retired status is final')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit equipment' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit equipment' });
    const nameInput = within(dialog).getByLabelText(/^Name/);
    const statusSelect = within(dialog).getByLabelText(/^Status/);

    expect(statusSelect).toBeDisabled();
    expect(statusSelect).toHaveValue('RETIRED');
    expect(
      within(dialog).getByText(
        'Retired is final. The status cannot change, but name and type can still be edited.',
      ),
    ).toBeInTheDocument();

    await user.clear(nameInput);
    await user.type(nameInput, 'Falcon ROV Archive');
    await user.selectOptions(within(dialog).getByLabelText(/^Type/), '4');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(equipmentMock.updateEquipment).toHaveBeenCalledWith(1, {
        name: 'Falcon ROV Archive',
        typeId: 4,
        status: 'RETIRED',
        version: 3,
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(await screen.findByText('Updated “Falcon ROV Archive”.')).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: 'Falcon ROV Archive', level: 1 }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(equipmentMock.getEquipment).toHaveBeenCalledTimes(2);
      expect(equipmentMock.listEquipmentHistory).toHaveBeenCalledTimes(2);
    });
  });

  it('resets history to the first page and refreshes after a status change', async () => {
    const available = makeEquipment({ ...falcon, status: 'AVAILABLE', version: 0 });
    const inUse = makeEquipment({ ...available, status: 'IN_USE', version: 1 });
    const firstPage = makePage(makeHistoryItems(10, 12), {
      page: 0,
      size: 10,
      totalElements: 12,
      totalPages: 2,
      first: true,
      last: false,
    });
    const secondPage = makePage(makeHistoryItems(2, 2), {
      page: 1,
      size: 10,
      totalElements: 12,
      totalPages: 2,
      first: false,
      last: true,
    });
    equipmentMock.getEquipment.mockReset();
    equipmentMock.getEquipment.mockResolvedValueOnce(available).mockResolvedValue(inUse);
    equipmentMock.listEquipmentHistory.mockImplementation((_id, page) =>
      Promise.resolve(page === 1 ? secondPage : firstPage),
    );
    equipmentMock.updateEquipment.mockResolvedValue(inUse);
    const { user } = renderApp({ initialEntries: ['/equipment/1'] });

    expect(
      await screen.findByRole('heading', { name: 'Falcon ROV', level: 1 }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => {
      expect(equipmentMock.listEquipmentHistory).toHaveBeenLastCalledWith(
        1,
        1,
        10,
        expect.anything(),
      );
    });
    expect(await screen.findByText('Page 2 of 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit equipment' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit equipment' });
    await user.selectOptions(within(dialog).getByLabelText(/^Status/), 'IN_USE');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => {
      expect(equipmentMock.updateEquipment).toHaveBeenCalledWith(1, {
        name: 'Falcon ROV',
        typeId: 4,
        status: 'IN_USE',
        version: 0,
      });
    });
    await waitFor(() => {
      expect(equipmentMock.listEquipmentHistory).toHaveBeenLastCalledWith(
        1,
        0,
        10,
        expect.anything(),
      );
      expect(equipmentMock.getEquipment).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('Page 1 of 2')).toBeInTheDocument();
  });

  it('deletes the equipment and returns to the list page', async () => {
    equipmentMock.deleteEquipment.mockResolvedValue(undefined);
    const { user } = renderApp({ initialEntries: ['/equipment/1'] });

    expect(
      await screen.findByRole('heading', { name: 'Falcon ROV', level: 1 }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    const dialog = await screen.findByRole('dialog', { name: 'Delete equipment?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete equipment' }));

    await waitFor(() => {
      expect(equipmentMock.deleteEquipment).toHaveBeenCalledWith(1, 2);
    });
    expect(
      await screen.findByRole('heading', { name: 'Equipment', level: 1 }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Deleted “Falcon ROV”.')).toBeInTheDocument();
    expect(equipmentMock.listEquipment).toHaveBeenCalled();
  });
});
