import { Test, TestingModule } from '@nestjs/testing';
import { GenresController } from './genres.controller';
import { GenresService } from './genres.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { UserRole } from '../../generated/prisma/client';

describe('GenresController', () => {
  let controller: GenresController;

  const genresService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };

  const actor = {
    id: 'admin-1',
    role: UserRole.SCHOOL_ADMIN,
    schoolId: 'school-1',
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [GenresController],
      providers: [
        {
          provide: GenresService,
          useValue: genresService,
        },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: jest.fn(() => true) })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: jest.fn(() => true) })
      .compile();

    controller = module.get<GenresController>(GenresController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('create', () => {
    it('passes the DTO and authenticated actor to the service', async () => {
      const dto = { name: 'History' };
      const createdGenre = { id: 'genre-1', ...dto };
      genresService.create.mockResolvedValue(createdGenre);

      await expect(controller.create(dto, actor)).resolves.toEqual(
        createdGenre,
      );

      expect(genresService.create).toHaveBeenCalledWith(dto, actor);
    });
  });

  describe('findAll', () => {
    it('passes the authenticated actor to the service', async () => {
      const genres = [{ id: 'genre-1', name: 'History' }];
      genresService.findAll.mockResolvedValue(genres);

      await expect(controller.findAll(actor)).resolves.toEqual(genres);

      expect(genresService.findAll).toHaveBeenCalledWith(actor);
    });
  });

  describe('findOne', () => {
    it('passes the genre ID and actor to the service', async () => {
      const genre = { id: 'genre-1', name: 'History' };
      genresService.findOne.mockResolvedValue(genre);

      await expect(
        controller.findOne('genre-1', actor),
      ).resolves.toEqual(genre);

      expect(genresService.findOne).toHaveBeenCalledWith('genre-1', actor);
    });
  });

  describe('update', () => {
    it('passes the genre ID, DTO and actor to the service', async () => {
      const dto = { name: 'Updated History' };
      const updatedGenre = { id: 'genre-1', ...dto };
      genresService.update.mockResolvedValue(updatedGenre);

      await expect(
        controller.update('genre-1', dto, actor),
      ).resolves.toEqual(updatedGenre);

      expect(genresService.update).toHaveBeenCalledWith(
        'genre-1',
        dto,
        actor,
      );
    });
  });

  describe('remove', () => {
    it('passes the genre ID and actor to the service', async () => {
      const response = { message: 'Genre deleted successfully' };
      genresService.remove.mockResolvedValue(response);

      await expect(
        controller.remove('genre-1', actor),
      ).resolves.toEqual(response);

      expect(genresService.remove).toHaveBeenCalledWith('genre-1', actor);
    });
  });
});
