import { Test, TestingModule } from '@nestjs/testing';
import { LibrariesController } from './libraries.controller';
import { LibrariesService } from './libraries.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { UserRole } from '../../generated/prisma/client';

describe('LibrariesController', () => {
  let controller: LibrariesController;

  const librariesService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findMine: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    findAssignments: jest.fn(),
    assignLibrarian: jest.fn(),
    removeLibrarian: jest.fn(),
  };

  const admin = {
    id: 'admin-1',
    role: UserRole.SCHOOL_ADMIN,
    schoolId: 'school-1',
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [LibrariesController],
      providers: [
        {
          provide: LibrariesService,
          useValue: librariesService,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: jest.fn(() => true) })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: jest.fn(() => true) })
      .compile();

    controller = module.get<LibrariesController>(LibrariesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('creates a library', async () => {
    const dto = {
      name: 'Main Library',
      code: 'MAIN',
    };
    const result = { id: 'library-1', ...dto };

    librariesService.create.mockResolvedValue(result);

    await expect(controller.create(dto, admin)).resolves.toEqual(result);

    expect(librariesService.create).toHaveBeenCalledWith(dto, admin);
  });

  it('lists libraries', async () => {
    const result = [{ id: 'library-1' }];
    librariesService.findAll.mockResolvedValue(result);

    await expect(controller.findAll(admin)).resolves.toEqual(result);

    expect(librariesService.findAll).toHaveBeenCalledWith(admin, undefined);
  });

  it('lists libraries filtered by school', async () => {
    librariesService.findAll.mockResolvedValue([]);

    await controller.findAll(admin, 'school-1');

    expect(librariesService.findAll).toHaveBeenCalledWith(
      admin,
      'school-1',
    );
  });

  it('returns the librarian assigned libraries', async () => {
    const librarian = {
      id: 'librarian-1',
      role: UserRole.LIBRARIAN,
      schoolId: 'school-1',
    };
    const result = [{ id: 'library-1' }];

    librariesService.findMine.mockResolvedValue(result);

    await expect(controller.findMine(librarian)).resolves.toEqual(result);

    expect(librariesService.findMine).toHaveBeenCalledWith(librarian);
  });

  it('returns a library by ID', async () => {
    const result = { id: 'library-1' };
    librariesService.findOne.mockResolvedValue(result);

    await expect(
      controller.findOne('library-1', admin),
    ).resolves.toEqual(result);

    expect(librariesService.findOne).toHaveBeenCalledWith(
      'library-1',
      admin,
    );
  });

  it('updates a library', async () => {
    const dto = { name: 'Updated Library' };
    const result = { id: 'library-1', ...dto };

    librariesService.update.mockResolvedValue(result);

    await expect(
      controller.update('library-1', dto, admin),
    ).resolves.toEqual(result);

    expect(librariesService.update).toHaveBeenCalledWith(
      'library-1',
      dto,
      admin,
    );
  });

  it('lists library assignments', async () => {
    const result = [{ id: 'assignment-1' }];
    librariesService.findAssignments.mockResolvedValue(result);

    await expect(
      controller.findAssignments('library-1', admin),
    ).resolves.toEqual(result);

    expect(librariesService.findAssignments).toHaveBeenCalledWith(
      'library-1',
      admin,
    );
  });

  it('assigns a librarian', async () => {
    const dto = { userId: 'librarian-2' };
    const result = { id: 'assignment-1' };

    librariesService.assignLibrarian.mockResolvedValue(result);

    await expect(
      controller.assignLibrarian('library-1', dto, admin),
    ).resolves.toEqual(result);

    expect(librariesService.assignLibrarian).toHaveBeenCalledWith(
      'library-1',
      'librarian-2',
      admin,
    );
  });

  it('removes a librarian assignment', async () => {
    const result = { message: 'Librarian assignment removed successfully' };
    librariesService.removeLibrarian.mockResolvedValue(result);

    await expect(
      controller.removeLibrarian(
        'library-1',
        'librarian-2',
        admin,
      ),
    ).resolves.toEqual(result);

    expect(librariesService.removeLibrarian).toHaveBeenCalledWith(
      'library-1',
      'librarian-2',
      admin,
    );
  });
});